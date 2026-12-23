#!/usr/bin/env python3
"""In-game battery percentage overlay for the Steam Deck (gamescope).

Started by the PK Batterie Decky backend with the *system* python3. Opens a
transparent, full-screen X11 window on gamescope's Xwayland, tagged
GAMESCOPE_EXTERNAL_OVERLAY so gamescope composites it above the game, and
draws a small pill with the battery percentage in the configured corner.

The window is mapped only while a game holds focus (or during a preview), so
it never covers the Steam UI. Its input shape is empty: it never steals
clicks or touches.

Pure logic at the top (sysfs battery reading, colours, geometry, message
validation) is unit tested; native X11/cairo calls live in Overlay and load
lazily, so importing this module needs no X server.

Protocol: the backend writes one JSON message per line on stdin:
  {"enabled": true, "display": "games", "position": "top-right", "opacity": 0.85}
  {"preview_seconds": 10}
EOF on stdin (backend gone) makes the renderer exit. Battery and focus are
polled locally; the window is repainted only when the displayed state
changes.

"display" picks where the pill appears: "games" (only while a game holds
focus), "outside" (only while the Steam UI holds focus) or "both".
"""
import ctypes
import ctypes.util
import json
import math
import os
import select
import sys
import time

POSITIONS = ("top-left", "top-right", "bottom-left", "bottom-right")
DISPLAY_MODES = ("games", "outside", "both")
DEFAULT_SETTINGS = {"enabled": True, "display": "games", "position": "top-right", "opacity": 0.85}
BATTERY_ROOT = "/sys/class/power_supply"
STEAM_UI_APP_ID = 769  # steamwebhelper; never a playable app id
FOCUS_POLL_SECONDS = 1.0
BATTERY_POLL_SECONDS = 5.0
PILL_PAD_X = 12
PILL_PAD_Y = 7
MARGIN = 14
RADIUS = 10
FONT_SIZE = 16.0


def read_battery(root=BATTERY_ROOT):
    """(percent, status) of the first real battery, or (None, "")."""
    try:
        entries = sorted(os.listdir(root))
    except OSError:
        return None, ""
    for entry in entries:
        base = os.path.join(root, entry)
        try:
            with open(os.path.join(base, "type"), encoding="utf-8") as handle:
                if handle.read().strip() != "Battery":
                    continue
            with open(os.path.join(base, "capacity"), encoding="utf-8") as handle:
                percent = int(handle.read().strip())
        except (OSError, ValueError):
            continue
        if not 0 <= percent <= 100:
            continue
        status = ""
        try:
            with open(os.path.join(base, "status"), encoding="utf-8") as handle:
                status = handle.read().strip()
        except OSError:
            pass
        return percent, status
    return None, ""


def pill_text(percent):
    """Pill label; charging is conveyed by colour, so no font glyph needed."""
    return "" if percent is None else f"{percent}%"


def level_color(percent, status):
    """(r, g, b) text colour: green while charging, amber/red when low."""
    if status == "Charging":
        return 0.36, 0.83, 0.42
    if percent is None:
        return 1.0, 1.0, 1.0
    if percent < 15:
        return 1.0, 0.36, 0.36
    if percent < 30:
        return 1.0, 0.78, 0.30
    return 1.0, 1.0, 1.0


def pill_geometry(screen_w, screen_h, text_w, text_h, position):
    """(x, y, w, h) of the pill holding text_w x text_h at the corner."""
    width = min(text_w + 2 * PILL_PAD_X, max(1, screen_w - 2 * MARGIN))
    height = text_h + 2 * PILL_PAD_Y
    x = MARGIN if position.endswith("left") else screen_w - MARGIN - width
    y = MARGIN if position.startswith("top") else screen_h - MARGIN - height
    return max(0, x), max(0, y), width, height


def valid_settings_fields(raw):
    """Subset of raw whose fields pass validation; unknown keys ignored."""
    if not isinstance(raw, dict):
        return {}
    out = {}
    if isinstance(raw.get("enabled"), bool):
        out["enabled"] = raw["enabled"]
    if raw.get("display") in DISPLAY_MODES:
        out["display"] = raw["display"]
    if raw.get("position") in POSITIONS:
        out["position"] = raw["position"]
    opacity = raw.get("opacity")
    if isinstance(opacity, (int, float)) and not isinstance(opacity, bool) and 0.2 <= opacity <= 1:
        out["opacity"] = float(opacity)
    return out


def validate_settings(raw):
    """Full settings: defaults overridden by every valid field of raw."""
    return {**DEFAULT_SETTINGS, **valid_settings_fields(raw)}


def in_game_from_focus(focused):
    """Whether a focused-app id means a game (not Steam UI, desktop or unknown).

    Hide when gamescope does not report the focused app: showing the pill
    everywhere is worse than missing it on an unsupported compositor.
    """
    return focused not in (None, 0, STEAM_UI_APP_ID)


def visible_in_context(display, in_game):
    """Whether the chosen display mode shows the pill in this focus state."""
    if display == "both":
        return True
    return in_game if display == "games" else not in_game


def should_show(config, percent, in_game, now, preview_until):
    """Whether the overlay should be visible at this moment."""
    if percent is None:
        return False
    if now < preview_until:
        return True
    return bool(config["enabled"]) and visible_in_context(config["display"], in_game)


def parse_message(line):
    """One stdin message -> dict of valid changes, or None if unusable."""
    try:
        raw = json.loads(line)
    except (TypeError, ValueError):
        return None
    if not isinstance(raw, dict):
        return None
    out = valid_settings_fields(raw)
    if "preview_seconds" in raw:
        seconds = raw["preview_seconds"]
        if isinstance(seconds, (int, float)) and not isinstance(seconds, bool) and 0 < seconds <= 60:
            out["preview_seconds"] = float(seconds)
    return out or None


# --------------------------------------------------------------------------- #
# Native X11 + cairo (loaded lazily, only when Overlay is instantiated)
# --------------------------------------------------------------------------- #

TRUE_COLOR = 4
INPUT_OUTPUT = 1
CW_BACK_PIXEL = 1 << 1
CW_BORDER_PIXEL = 1 << 3
CW_OVERRIDE_REDIRECT = 1 << 9
CW_COLORMAP = 1 << 13
XA_CARDINAL = 6
PROP_MODE_REPLACE = 0
CAIRO_OPERATOR_SOURCE = 1
CAIRO_OPERATOR_OVER = 2
CAIRO_FORMAT_ARGB32 = 0
ZPIXMAP = 2
FONT_SLANT_NORMAL = 0
FONT_WEIGHT_NORMAL = 0
FONT_WEIGHT_BOLD = 1


class XVisualInfo(ctypes.Structure):
    _fields_ = [
        ("visual", ctypes.c_void_p), ("visualid", ctypes.c_ulong),
        ("screen", ctypes.c_int), ("depth", ctypes.c_int), ("c_class", ctypes.c_int),
        ("red_mask", ctypes.c_ulong), ("green_mask", ctypes.c_ulong),
        ("blue_mask", ctypes.c_ulong), ("colormap_size", ctypes.c_int),
        ("bits_per_rgb", ctypes.c_int),
    ]


class XSetWindowAttributes(ctypes.Structure):
    _fields_ = [
        ("background_pixmap", ctypes.c_ulong), ("background_pixel", ctypes.c_ulong),
        ("border_pixmap", ctypes.c_ulong), ("border_pixel", ctypes.c_ulong),
        ("bit_gravity", ctypes.c_int), ("win_gravity", ctypes.c_int),
        ("backing_store", ctypes.c_int), ("backing_planes", ctypes.c_ulong),
        ("backing_pixel", ctypes.c_ulong), ("save_under", ctypes.c_int),
        ("event_mask", ctypes.c_long), ("do_not_propagate_mask", ctypes.c_long),
        ("override_redirect", ctypes.c_int), ("colormap", ctypes.c_ulong),
        ("cursor", ctypes.c_ulong),
    ]


class XWindowAttributes(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_int), ("y", ctypes.c_int), ("width", ctypes.c_int),
        ("height", ctypes.c_int), ("border_width", ctypes.c_int), ("depth", ctypes.c_int),
        ("visual", ctypes.c_void_p), ("root", ctypes.c_ulong), ("c_class", ctypes.c_int),
        ("bit_gravity", ctypes.c_int), ("win_gravity", ctypes.c_int),
        ("backing_store", ctypes.c_int), ("backing_planes", ctypes.c_ulong),
        ("backing_pixel", ctypes.c_ulong), ("save_under", ctypes.c_int),
        ("colormap", ctypes.c_ulong), ("map_installed", ctypes.c_int),
        ("map_state", ctypes.c_int), ("all_event_masks", ctypes.c_long),
        ("your_event_mask", ctypes.c_long), ("do_not_propagate_mask", ctypes.c_long),
        ("override_redirect", ctypes.c_int), ("screen", ctypes.c_void_p),
    ]


class XImage(ctypes.Structure):
    _fields_ = [
        ("width", ctypes.c_int), ("height", ctypes.c_int), ("xoffset", ctypes.c_int),
        ("format", ctypes.c_int), ("data", ctypes.POINTER(ctypes.c_ubyte)),
        ("byte_order", ctypes.c_int), ("bitmap_unit", ctypes.c_int),
        ("bitmap_bit_order", ctypes.c_int), ("bitmap_pad", ctypes.c_int),
        ("depth", ctypes.c_int), ("bytes_per_line", ctypes.c_int),
        ("bits_per_pixel", ctypes.c_int), ("red_mask", ctypes.c_ulong),
        ("green_mask", ctypes.c_ulong), ("blue_mask", ctypes.c_ulong),
    ]


class CairoTextExtents(ctypes.Structure):
    _fields_ = [
        ("x_bearing", ctypes.c_double), ("y_bearing", ctypes.c_double),
        ("width", ctypes.c_double), ("height", ctypes.c_double),
        ("x_advance", ctypes.c_double), ("y_advance", ctypes.c_double),
    ]


def _sig(lib, name, restype, *argtypes):
    fn = getattr(lib, name)
    fn.restype = restype
    fn.argtypes = list(argtypes)
    return fn


def _load(*names):
    for name in names:
        if not name:
            continue
        try:
            return ctypes.CDLL(name)
        except OSError:
            continue
    return None


class Overlay:
    """Transparent gamescope overlay window showing one battery pill."""

    def __init__(self, display=b":0"):
        self.x11 = _load("libX11.so.6", ctypes.util.find_library("X11"))
        self.cairo = _load("libcairo.so.2", ctypes.util.find_library("cairo"))
        # Without libXext the window would swallow every click in the game.
        self.xext = _load("libXext.so.6", ctypes.util.find_library("Xext"))
        if self.x11 is None or self.cairo is None:
            raise RuntimeError("libX11 or libcairo not found")
        if self.xext is None:
            raise RuntimeError("libXext not found (needed to ignore input)")
        self._bind()
        self.dpy = self.XOpenDisplay(display)
        if not self.dpy:
            raise RuntimeError(f"cannot open display {display.decode()}")
        screen = self.XDefaultScreen(self.dpy)
        self.root = self.XRootWindow(self.dpy, screen)
        self.width = self.XDisplayWidth(self.dpy, screen)
        self.height = self.XDisplayHeight(self.dpy, screen)

        vinfo = XVisualInfo()
        if not self.XMatchVisualInfo(self.dpy, screen, 32, TRUE_COLOR, ctypes.byref(vinfo)):
            raise RuntimeError("no 32-bit ARGB visual")

        attrs = XSetWindowAttributes()
        attrs.colormap = self.XCreateColormap(self.dpy, self.root, vinfo.visual, 0)
        attrs.background_pixel = 0
        attrs.border_pixel = 0
        attrs.override_redirect = 1
        mask = CW_COLORMAP | CW_BACK_PIXEL | CW_BORDER_PIXEL | CW_OVERRIDE_REDIRECT
        self.win = self.XCreateWindow(
            self.dpy, self.root, 0, 0, self.width, self.height, 0, 32,
            INPUT_OUTPUT, vinfo.visual, mask, ctypes.byref(attrs),
        )
        self.XStoreName(self.dpy, self.win, b"PK Batterie")

        # Tag before the first map: gamescope sizes the overlay at map time.
        one = ctypes.c_long(1)
        atom = self.XInternAtom(self.dpy, b"GAMESCOPE_EXTERNAL_OVERLAY", 0)
        self.XChangeProperty(
            self.dpy, self.win, atom, XA_CARDINAL, 32,
            PROP_MODE_REPLACE, ctypes.byref(one), 1,
        )

        shape = _sig(
            self.xext, "XShapeCombineRectangles", None,
            ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
            ctypes.c_int, ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        )
        shape(self.dpy, self.win, 2, 0, 0, None, 0, 0, 0)  # ShapeInput, ShapeSet

        # cairo's Xlib backend renders nothing on gamescope's Xwayland, so draw
        # into an off-screen ARGB image and push the pixels with XPutImage.
        window_attrs = XWindowAttributes()
        if not self.XGetWindowAttributes(self.dpy, self.win, ctypes.byref(window_attrs)):
            raise RuntimeError("cannot read window attributes")
        self.surface = self.cairo.cairo_image_surface_create(
            CAIRO_FORMAT_ARGB32, self.width, self.height,
        )
        self.cr = self.cairo.cairo_create(self.surface)
        self.data = self.cairo.cairo_image_surface_get_data(self.surface)
        self.stride = self.cairo.cairo_image_surface_get_stride(self.surface)
        self.gc = self.XCreateGC(self.dpy, self.win, 0, None)
        self.ximage = self.XCreateImage(
            self.dpy, window_attrs.visual, 32, ZPIXMAP, 0,
            self.data, self.width, self.height, 32, self.stride,
        )
        self.fd = self.XConnectionNumber(self.dpy)
        self.focus_atom = self.XInternAtom(self.dpy, b"GAMESCOPE_FOCUSED_APP", 0)
        self.mapped = False
        self._signature = None
        self.XFlush(self.dpy)
        self._last_log = None

    def _log_state(self, **state):
        """Log focus/display transitions so visibility bugs are diagnosable."""
        key = tuple(sorted(state.items()))
        if key == self._last_log:
            return
        self._last_log = key
        details = " ".join(f"{name}={value}" for name, value in state.items())
        print(f"pk-battery: {time.strftime('%H:%M:%S')} {details}", file=sys.stderr, flush=True)

    def _bind(self):
        x11, cairo = self.x11, self.cairo
        c_int, c_uint, c_long, c_ulong = ctypes.c_int, ctypes.c_uint, ctypes.c_long, ctypes.c_ulong
        c_void_p, c_char_p, c_double = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_double
        byref, POINTER = ctypes.byref, ctypes.POINTER
        self.XOpenDisplay = _sig(x11, "XOpenDisplay", c_void_p, c_char_p)
        self.XDefaultScreen = _sig(x11, "XDefaultScreen", c_int, c_void_p)
        self.XRootWindow = _sig(x11, "XRootWindow", c_ulong, c_void_p, c_int)
        self.XDisplayWidth = _sig(x11, "XDisplayWidth", c_int, c_void_p, c_int)
        self.XDisplayHeight = _sig(x11, "XDisplayHeight", c_int, c_void_p, c_int)
        self.XMatchVisualInfo = _sig(x11, "XMatchVisualInfo", c_int, c_void_p, c_int, c_int, c_int, POINTER(XVisualInfo))
        self.XCreateColormap = _sig(x11, "XCreateColormap", c_ulong, c_void_p, c_ulong, c_void_p, c_int)
        self.XCreateWindow = _sig(
            x11, "XCreateWindow", c_ulong, c_void_p, c_ulong, c_int, c_int, c_int,
            c_int, c_uint, c_uint, c_uint, c_void_p, c_ulong, POINTER(XSetWindowAttributes),
        )
        self.XStoreName = _sig(x11, "XStoreName", None, c_void_p, c_ulong, c_char_p)
        self.XGetWindowAttributes = _sig(x11, "XGetWindowAttributes", c_int, c_void_p, c_ulong, POINTER(XWindowAttributes))
        self.XCreateGC = _sig(x11, "XCreateGC", c_void_p, c_void_p, c_ulong, c_ulong, c_void_p)
        self.XCreateImage = _sig(
            x11, "XCreateImage", POINTER(XImage), c_void_p, c_void_p, c_uint, c_int,
            c_int, c_void_p, c_uint, c_uint, c_int, c_int,
        )
        self.XPutImage = _sig(
            x11, "XPutImage", c_int, c_void_p, c_ulong, c_void_p, POINTER(XImage),
            c_int, c_int, c_int, c_int, c_uint, c_uint,
        )
        self.XInternAtom = _sig(x11, "XInternAtom", c_ulong, c_void_p, c_char_p, c_int)
        self.XChangeProperty = _sig(
            x11, "XChangeProperty", None, c_void_p, c_ulong, c_ulong, c_ulong,
            c_int, c_int, c_void_p, c_int,
        )
        self.XConnectionNumber = _sig(x11, "XConnectionNumber", c_int, c_void_p)
        self.XMapWindow = _sig(x11, "XMapWindow", None, c_void_p, c_ulong)
        self.XUnmapWindow = _sig(x11, "XUnmapWindow", None, c_void_p, c_ulong)
        self.XFlush = _sig(x11, "XFlush", None, c_void_p)
        self.XPending = _sig(x11, "XPending", c_int, c_void_p)
        self.XNextEvent = _sig(x11, "XNextEvent", None, c_void_p, c_void_p)
        self.XGetWindowProperty = _sig(
            x11, "XGetWindowProperty", c_int, c_void_p, c_ulong, c_ulong, c_long,
            c_long, c_int, c_ulong, POINTER(c_ulong), POINTER(c_int), POINTER(c_ulong),
            POINTER(c_ulong), POINTER(POINTER(ctypes.c_ubyte)),
        )
        self.XFree = _sig(x11, "XFree", c_int, c_void_p)
        cairo.cairo_image_surface_create = _sig(cairo, "cairo_image_surface_create", c_void_p, c_int, c_int, c_int)
        cairo.cairo_image_surface_get_data = _sig(cairo, "cairo_image_surface_get_data", c_void_p, c_void_p)
        cairo.cairo_image_surface_get_stride = _sig(cairo, "cairo_image_surface_get_stride", c_int, c_void_p)
        cairo.cairo_create = _sig(cairo, "cairo_create", c_void_p, c_void_p)
        cairo.cairo_set_operator = _sig(cairo, "cairo_set_operator", None, c_void_p, c_int)
        cairo.cairo_set_source_rgba = _sig(cairo, "cairo_set_source_rgba", None, c_void_p, c_double, c_double, c_double, c_double)
        cairo.cairo_rectangle = _sig(cairo, "cairo_rectangle", None, c_void_p, c_double, c_double, c_double, c_double)
        cairo.cairo_fill = _sig(cairo, "cairo_fill", None, c_void_p)
        cairo.cairo_fill_preserve = _sig(cairo, "cairo_fill_preserve", None, c_void_p)
        cairo.cairo_new_path = _sig(cairo, "cairo_new_path", None, c_void_p)
        cairo.cairo_new_sub_path = _sig(cairo, "cairo_new_sub_path", None, c_void_p)
        cairo.cairo_arc = _sig(cairo, "cairo_arc", None, c_void_p, c_double, c_double, c_double, c_double, c_double)
        cairo.cairo_close_path = _sig(cairo, "cairo_close_path", None, c_void_p)
        cairo.cairo_set_line_width = _sig(cairo, "cairo_set_line_width", None, c_void_p, c_double)
        cairo.cairo_stroke = _sig(cairo, "cairo_stroke", None, c_void_p)
        cairo.cairo_select_font_face = _sig(cairo, "cairo_select_font_face", None, c_void_p, c_char_p, c_int, c_int)
        cairo.cairo_set_font_size = _sig(cairo, "cairo_set_font_size", None, c_void_p, c_double)
        cairo.cairo_text_extents = _sig(cairo, "cairo_text_extents", None, c_void_p, c_char_p, POINTER(CairoTextExtents))
        cairo.cairo_move_to = _sig(cairo, "cairo_move_to", None, c_void_p, c_double, c_double)
        cairo.cairo_show_text = _sig(cairo, "cairo_show_text", None, c_void_p, c_char_p)
        cairo.cairo_surface_flush = _sig(cairo, "cairo_surface_flush", None, c_void_p)

    def drain_events(self):
        event = ctypes.create_string_buffer(256)
        while self.XPending(self.dpy):
            self.XNextEvent(self.dpy, event)

    def focused_app(self):
        """Game app id gamescope reports as focused, or None if unsupported."""
        if not self.focus_atom:
            return None
        actual_type = ctypes.c_ulong()
        actual_format = ctypes.c_int()
        nitems = ctypes.c_ulong()
        bytes_after = ctypes.c_ulong()
        prop = ctypes.POINTER(ctypes.c_ubyte)()
        status = self.XGetWindowProperty(
            self.dpy, self.root, self.focus_atom, 0, 1, 0, XA_CARDINAL,
            ctypes.byref(actual_type), ctypes.byref(actual_format),
            ctypes.byref(nitems), ctypes.byref(bytes_after), ctypes.byref(prop),
        )
        try:
            if status != 0 or actual_type.value == 0 or actual_format.value != 32:
                return None  # property absent or unreadable: old gamescope fallback
            if nitems.value < 1:
                return 0  # property present but no app focused
            if not prop:
                return None
            return int(ctypes.cast(prop, ctypes.POINTER(ctypes.c_ulong))[0])
        finally:
            if prop:
                self.XFree(prop)

    def sync(self, show, text, color, position, opacity):
        """Map, unmap or repaint so the window matches the wanted state."""
        signature = (show, text, color, position, opacity)
        if signature == self._signature:
            return
        self._signature = signature
        if show != self.mapped:
            print(f"pk-battery: {time.strftime('%H:%M:%S')} {'show' if show else 'hide'}", file=sys.stderr, flush=True)
        if not show:
            if self.mapped:
                self.XUnmapWindow(self.dpy, self.win)
                self.XFlush(self.dpy)
                self.mapped = False
            return
        # Map first: pixels pushed to an unmapped window have no backing store
        # and are dropped by the X server.
        if not self.mapped:
            self.XMapWindow(self.dpy, self.win)
            self.XFlush(self.dpy)
            self.mapped = True
        self._draw(text, color, position, opacity)

    def _rounded_path(self, x, y, w, h, r):
        cairo, cr = self.cairo, self.cr
        cairo.cairo_new_path(cr)
        cairo.cairo_new_sub_path(cr)
        cairo.cairo_arc(cr, x + w - r, y + r, r, -math.pi / 2, 0)
        cairo.cairo_arc(cr, x + w - r, y + h - r, r, 0, math.pi / 2)
        cairo.cairo_arc(cr, x + r, y + h - r, r, math.pi / 2, math.pi)
        cairo.cairo_arc(cr, x + r, y + r, r, math.pi, 3 * math.pi / 2)
        cairo.cairo_close_path(cr)

    def _draw(self, text, color, position, opacity):
        cairo, cr = self.cairo, self.cr
        cairo.cairo_set_operator(cr, CAIRO_OPERATOR_SOURCE)
        cairo.cairo_set_source_rgba(cr, 0, 0, 0, 0)
        cairo.cairo_rectangle(cr, 0, 0, self.width, self.height)
        cairo.cairo_fill(cr)
        cairo.cairo_set_operator(cr, CAIRO_OPERATOR_OVER)

        cairo.cairo_select_font_face(cr, b"sans-serif", FONT_SLANT_NORMAL, FONT_WEIGHT_BOLD)
        cairo.cairo_set_font_size(cr, FONT_SIZE)
        extents = CairoTextExtents()
        cairo.cairo_text_extents(cr, text.encode("utf-8"), ctypes.byref(extents))
        x, y, w, h = pill_geometry(self.width, self.height, extents.width, extents.height, position)

        self._rounded_path(x, y, w, h, RADIUS)
        cairo.cairo_set_source_rgba(cr, 0.05, 0.05, 0.07, 0.85 * opacity)
        cairo.cairo_fill_preserve(cr)
        cairo.cairo_set_line_width(cr, 1.0)
        cairo.cairo_set_source_rgba(cr, 1, 1, 1, 0.16 * opacity)
        cairo.cairo_stroke(cr)

        # The user-facing opacity covers the whole pill, including its text:
        # keeping the text fully opaque made low opacity look like it did nothing.
        cairo.cairo_set_source_rgba(cr, *color, opacity)
        cairo.cairo_move_to(
            cr,
            x + (w - extents.width) / 2 - extents.x_bearing,
            y + (h - extents.height) / 2 - extents.y_bearing,
        )
        cairo.cairo_show_text(cr, text.encode("utf-8"))
        cairo.cairo_surface_flush(self.surface)
        self.XPutImage(self.dpy, self.win, self.gc, self.ximage, 0, 0, 0, 0, self.width, self.height)
        self.XFlush(self.dpy)


def main():
    config = dict(DEFAULT_SETTINGS)
    preview_until = 0.0
    percent, status = None, ""
    focused = None
    overlay = None
    next_battery = 0.0
    next_focus = 0.0
    last_error = 0.0
    buffer = b""
    stdin_fd = sys.stdin.fileno()

    while True:
        now = time.monotonic()
        if now >= next_battery:
            percent, status = read_battery()
            next_battery = now + BATTERY_POLL_SECONDS
        if overlay is None:
            try:
                overlay = Overlay()
            except Exception as exc:  # display may appear later; retry
                if now - last_error >= 30:
                    print(f"pk-battery: {exc}", file=sys.stderr, flush=True)
                    last_error = now
                time.sleep(2)
                continue
        if now >= next_focus:
            try:
                focused = overlay.focused_app()
            except Exception:
                focused = None
            next_focus = now + FOCUS_POLL_SECONDS

        in_game = in_game_from_focus(focused)
        show = should_show(config, percent, in_game, now, preview_until)
        overlay._log_state(
            focused=focused, in_game=in_game, show=show,
            display=config["display"], enabled=config["enabled"],
        )
        overlay.sync(show, pill_text(percent), level_color(percent, status),
                     config["position"], config["opacity"])

        timeout = max(0.0, min(next_battery, next_focus) - now)
        if preview_until > now:
            timeout = min(timeout, preview_until - now)
        readable, _, _ = select.select([stdin_fd, overlay.fd], [], [], timeout)
        if overlay.fd in readable:
            overlay.drain_events()
        if stdin_fd in readable:
            chunk = os.read(stdin_fd, 4096)
            if not chunk:
                break  # backend gone
            buffer += chunk
            while b"\n" in buffer:
                line, buffer = buffer.split(b"\n", 1)
                message = parse_message(line.decode("utf-8", "replace"))
                if not message:
                    continue
                preview = message.pop("preview_seconds", None)
                previous = dict(config)
                config.update({k: v for k, v in message.items() if k in DEFAULT_SETTINGS})
                if preview is not None:
                    preview_until = time.monotonic() + preview
                    print(f"pk-battery: {time.strftime('%H:%M:%S')} preview {preview:g}s", file=sys.stderr, flush=True)
                if any(config[key] != previous[key] for key in DEFAULT_SETTINGS):
                    print(
                        f"pk-battery: {time.strftime('%H:%M:%S')} settings "
                        f"display={config['display']} enabled={config['enabled']} "
                        f"position={config['position']} opacity={config['opacity']}",
                        file=sys.stderr, flush=True,
                    )

    if overlay is not None and overlay.mapped:
        overlay.XUnmapWindow(overlay.dpy, overlay.win)
        overlay.XFlush(overlay.dpy)


if __name__ == "__main__":
    main()

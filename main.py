"""PK Capture backend: binds R4 to the Steam Screenshot action per game.

Steam Input reads the personal layout at game launch from
`<steamapps>/Steam Controller Configs/<uid>/config/<appid>/controller_neptune.vdf`.
The binding is written by NAME (`controller_action SCREENSHOT`) on the R4 paddle
(`button_back_right_upper`), so no reverse-engineered action IDs are needed.
"""

import glob
import os
import re
from typing import Optional, Tuple

from decky_plugin import logger, DECKY_PLUGIN_DIR

SCREENSHOT_BINDING = "controller_action SCREENSHOT, , "
BINDING_LINE = f'"binding"\t\t"{SCREENSHOT_BINDING}"'
R4_INPUT = "button_back_right_upper"


def configs_root() -> Optional[str]:
    """`…/Steam Controller Configs/<uid>/config` for the current Steam user."""
    matches = glob.glob("/home/deck/.local/share/Steam/steamapps/common/Steam Controller Configs/*/config")
    return matches[0] if matches else None


def config_path(appid: int) -> Optional[str]:
    root = configs_root()
    return os.path.join(root, str(appid), "controller_neptune.vdf") if root else None


def empty_activators_block(input_name: str) -> str:
    """VDF fragment of an input whose activators are still empty."""
    return (
        f'"{input_name}"\n\t\t\t{{\n'
        '\t\t\t\t"activators"\n\t\t\t\t{\n\t\t\t\t}\n'
        '\t\t\t\t"disabled_activators"\n\t\t\t\t{\n\t\t\t\t}\n'
        "\t\t\t}"
    )


def filled_activators_block(input_name: str) -> str:
    """Same fragment with the R4 paddle bound to the screenshot action."""
    return (
        f'"{input_name}"\n\t\t\t{{\n'
        '\t\t\t\t"activators"\n\t\t\t\t{\n'
        '\t\t\t\t\t"Full_Press"\n\t\t\t\t\t{\n'
        '\t\t\t\t\t\t"bindings"\n\t\t\t\t\t\t{\n'
        f"\t\t\t\t\t\t\t{BINDING_LINE}\n"
        '\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t}\n'
        '\t\t\t\t"disabled_activators"\n\t\t\t\t{\n\t\t\t\t}\n'
        "\t\t\t}"
    )


def block_span(text: str, input_name: str) -> Optional[Tuple[int, int]]:
    """Character span of the named input block inside a group, or None."""
    marker = f'"{input_name}"\n\t\t\t{{\n\t\t\t\t"activators"\n\t\t\t\t{{'
    start = text.find(marker)
    if start == -1:
        return None
    disabled = text.find('"disabled_activators"', start)
    if disabled == -1:
        return None
    disabled_open = text.find("{", disabled)
    disabled_close = text.find("}", disabled_open + 1)
    block_close = text.find("}", disabled_close + 1)
    if block_close == -1:
        return None
    return start, block_close + 1


def patch_neptune(text: str) -> Tuple[str, str]:
    """Bind R4 to the screenshot action. Returns (text, outcome)."""
    span = block_span(text, R4_INPUT)
    if span is None:
        empty = empty_activators_block(R4_INPUT)
        position = text.find(empty)
        if position == -1:
            return text, "input_not_found"
        return text[:position] + filled_activators_block(R4_INPUT) + text[position + len(empty):], "applied"
    block = text[span[0]:span[1]]
    if SCREENSHOT_BINDING.strip() in re.sub(r"\s+", " ", block):
        return text, "already"
    filled = filled_activators_block(R4_INPUT)
    return text[:span[0]] + filled + text[span[1]:], "applied"


class Plugin:
    async def apply_one(self, appid: int) -> str:
        """Bind R4 = screenshot for one game. Returns applied/already/error…"""
        path = config_path(int(appid))
        if path is None:
            logger.error("PK Capture: dossier Steam Controller Configs introuvable")
            return "no_config_root"
        if os.path.exists(path):
            with open(path, encoding="utf-8", errors="replace") as handle:
                text = handle.read()
            new_text, outcome = patch_neptune(text)
            if outcome == "applied":
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(new_text)
                logger.info(f"PK Capture: R4 = capture écrit pour {appid}")
            return outcome
        template = os.path.join(DECKY_PLUGIN_DIR, "template_neptune.vdf")
        if not os.path.exists(template):
            logger.error("PK Capture: template_neptune.vdf manquant")
            return "no_template"
        with open(template, encoding="utf-8") as handle:
            text = handle.read()
        new_text, _outcome = patch_neptune(text)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(new_text)
        logger.info(f"PK Capture: config créée avec R4 = capture pour {appid}")
        return "applied"

    async def _unload(self) -> None:
        pass

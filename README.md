# Human Anatomy 3D Viewer

An interactive 3D model of the human body for studying anatomy, right in the browser.

- **Whole body, in layers**, with realistic colours: muscles over vessels, nerves, organs and bones.
- **Body systems panel** for 11 systems. Each one opens into groups (for example Muscles › Upper limb › Forearm), and every row has show/hide and "show only this" buttons.
- **Level of detail**: "Large groups" selects whole blocks (such as all the arteries of one region), and "Every structure" selects single parts.
- **Click a part** and the rest of the body fades. A card shows its path, side, a full description, and for key parts the function, hormones, or origin/insertion/nerve supply.
- **Card actions** (each with a keyboard shortcut): Isolate (I), Hide (H), See-through (T), Fade rest (F), Center (C), Pin (P), Reveal all (R).
- **Toolbar**: preset views, a section cut with a slider, X-ray/vessels/nerves modes, recenter, pins, and undo/redo.
- **Search** by name, Latin name or everyday name (for example "bicuspid valve" or "collarbone"), and fly straight to the part.
- **Male / female switch**: the female body adds the uterus, ovaries, uterine tubes, vagina and breasts.
- **Finding hidden parts**: a parts list inside every group, clickable breadcrumbs, "Nearby parts" links, and **Look inside**, which cuts the selected part open. The part you pick turns white and the rest of its group turns blue.
- **Body regions** layer (skin areas such as the cubital fossa), hidden at start.
- **Phones**: bigger buttons, a swipe-up info card, double-tap to zoom, a full-screen button, landscape layout and lighter effects.

## Credits and license

3D models and descriptions come from [Z-Anatomy](https://www.z-anatomy.com/) (CC BY-SA 4.0; descriptions partly come from Wikipedia, CC BY-SA). The models were simplified for the web with Blender (`tools/export_systems.py`), and `tools/build_descriptions.py` builds `descriptions.json`. Body regions, peritoneum and pleura come from the Z-Anatomy Blender atlas (`tools/export_new.py`), and Latin names come from its TA2 list (`tools/build_synonyms.py` builds `synonyms.json`). Female organs come from the [HuBMAP Human Reference Atlas](https://humanatlas.io/3d-reference-library) (Visible Human Female, CC BY 4.0), fitted to this body's pelvis. Because of the share-alike terms, the models and descriptions stay under CC BY-SA 4.0.
For studying, not for medical advice.

# Human Anatomy 3D Viewer

An interactive 3D model of the human body for studying anatomy, right in the browser.

- **Whole body, in layers**, with realistic colours: muscles over vessels, nerves, organs and bones.
- **Body systems panel** for 11 systems. Each one opens into groups (for example Muscles › Upper limb › Forearm), and every row has show/hide and "show only this" buttons.
- **Level of detail**: "Large groups" selects whole blocks (such as all the arteries of one region), and "Every structure" selects single parts.
- **Click a part** and the rest of the body fades. A card shows its path, side, a full description, and for key parts the function, hormones, or origin/insertion/nerve supply.
- **Card actions** (each with a keyboard shortcut): Isolate (I), Hide (H), See-through (T), Fade rest (F), Center (C), Pin (P), Reveal all (R).
- **Toolbar**: preset views, a section cut with a slider, X-ray/vessels/nerves modes, recenter, pins, and undo/redo.
- **Search** by name or common name (for example "anterior pituitary").

## Credits and license

3D models and descriptions come from [Z-Anatomy](https://www.z-anatomy.com/) (CC BY-SA 4.0; descriptions partly come from Wikipedia, CC BY-SA). The models were simplified for the web with Blender (`tools/export_systems.py`), and `tools/build_descriptions.py` builds `descriptions.json`. Because of the share-alike terms, the models and descriptions stay under CC BY-SA 4.0.
For studying, not for medical advice.

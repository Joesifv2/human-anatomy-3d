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
- **Phones**: bigger buttons, a swipe-up info card, double-tap to set the turning point, a full-screen button, landscape layout and lighter effects.
- **Moving**: zoom toward the pointer, double-click any spot to turn around it, and a slide mode to pan.
- **In-depth view** (D): one organ on its own, with a pull-apart slider, peel layers, a part-by-part tour, labels, and a blood flow animation for the heart.
- **Muscle attachments** (red origin, blue insertion patches on the bones) and **bony landmarks** (gold dots) on the info card.
- **Guides**: body planes, reference lines, direction words and movement arrows.
- **Close-ups**: skin layers (with the 5 epidermis layers), muscle fibre, a contracting sarcomere, and a nerve-muscle junction with the signal animated step by step.
- **Performance panel**: shadows, faster rendering, merged pieces (about 7 draw calls instead of 3,000), and high-detail muscles.
- **Install as an app** (download button): works offline and updates itself, with steps for phones and computers.
- **Full guide**: a step-by-step tutorial of every button and mode.

## Credits and license

3D models and descriptions come from [Z-Anatomy](https://www.z-anatomy.com/) (CC BY-SA 4.0; descriptions partly come from Wikipedia, CC BY-SA). The models were simplified for the web with Blender (`tools/export_systems.py`), and `tools/build_descriptions.py` builds `descriptions.json`. Body regions, peritoneum and pleura come from the Z-Anatomy Blender atlas (`tools/export_new.py`), and Latin names come from its TA2 list (`tools/build_synonyms.py` builds `synonyms.json`). Female organs come from the [HuBMAP Human Reference Atlas](https://humanatlas.io/3d-reference-library) (Visible Human Female, CC BY 4.0), fitted to this body's pelvis. Muscle attachments, landmarks and guides also come from the Z-Anatomy atlas (`tools/export_more.py`). The skin close-up uses the [OrganUI Skin](https://github.com/organui/skin-3d) model (CC0); the muscle fibre, sarcomere and junction close-ups are original schematic models. Because of the share-alike terms, the models and descriptions stay under CC BY-SA 4.0.
For studying, not for medical advice.

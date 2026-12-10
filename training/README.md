# TALOS Land Survey operator training

## V0.9.1 Beta

Open **Training Academy** from the TALOS header. It opens a separate tab with six lessons driven by the standard survey tools and the public HQ demo. Use **Previous lesson**, **Next lesson** and **Show hint**. The practice project and lesson progress are held in that tab. **Reset training** clears the practice session. Local survey imports and project saving are disabled there, and practice reports carry the training notice.

In Review & Group, select the group checkboxes and choose **Merge selected groups**. The first selected group in schedule order provides a default name, which you can change. To keep an existing group and add items, select the full group and the individual measurements, then choose **Add to group**. To remove an individual measurement, expand its group, select just that measurement and choose **Ungroup selected**. For a partial group merge, review the confirmation before moving the selected members. Hidden, filtered-out and unselected members stay in their original groups.

The Academy is a prototype. Progress tracks core app actions during the current session. It does not score tracing accuracy, snapping quality or whether a gap or overlap was resolved correctly.

**TRAINING DATA — NOT FOR COMMERCIAL USE**

Use the public Head Office demo from the application's welcome dialogue. These exercises use visual interpretation. The synthetic geometry exercise provides exact numerical checks.

## Operator quick start

In V0.8.1 Beta, Standard Mode opens the verification wizard after importing a survey folder or the demo. Enter your name once. Compare the crosshair with each physical target in numerical order. Use **Confirm & Next** to retain the observation, or **Skip with Reason** when a useful check is unavailable.

Record a decision and explanation before defining the boundary. For the public demo or desktop imagery without survey targets, choose **Verification unavailable** and explain why. If a physical target and imported point visibly disagree, record **Further investigation required**. Save the TALOS project to retain your checks. Advanced Mode opens the same records from **Survey Verification** in the header.

The overlay starts at 609.6 × 609.6 mm. Drag it into position, rotate using the top handle and resize using the green edge and corner handles. Check the explicit overlay confirmation only after fitting it to a visible target. Change the survey reference size in **Reference dimensions and notes** or override it for one marker. Zooming enlarges the raster pixels without improving resolution. The overlay estimates visible dimensions and does not establish positional accuracy or replace the independent baseline check, which is not included in this beta.

In V0.8.2 Beta, expand **Survey import summary** to check which files were read and how many markers were identified. Review & Group displays classified coverage within the operational boundary after exclusions. Overlaps count once toward completion and are flagged separately. Use **Classify remaining land** to preview and fill gaps.

In V0.8.4 Beta, entering **Measure land** for the first time fits the operational boundary with padding. Sites with a clear dominant edge direction are aligned to it. The map toolbar rotates the view, resets grid north or fits the boundary again. The number field accepts degrees and applies on Enter or when you leave the field. The review map and exported maps display the chosen rotation. Save the project to retain the view.

Hosted **Load Demo Data** packages can use **Skip Validation — Training Only** to practise drawing without repeating marker review. The full wizard remains available, and the skip appears in the report as a training limitation. To reopen a saved demo project with the skip control available for a fresh verification decision, first load its matching package through **Load Demo Data**, then reopen the project. A locally loaded package cannot expose the shortcut.

In V0.8.5 Beta, choose **Edit Operational Boundary** in Measure Land without leaving Stage 4. Drag solid vertices to move them, or drag diamonds to insert vertices. Select a solid vertex and use **Delete selected vertex** to remove it. Confirm or cancel the boundary edit to return to the previous tool. In Advanced Mode the same action is under **Advanced / survey QA**.

Use **Select / edit** for midpoint editing on ordinary measurements, including lines and polygon holes. Disconnected areas are edited one feature at a time. Edits affect the selected feature only. Adjacent features remain as drawn, so use reconciliation and gap management after changing a shared edge.

In V0.8.6 Beta, turn on **Precision Loupe** from the Measure Land sidebar. The white crosshair follows the cursor and the cyan ring shows the active snap target. The loupe requests a small window of source pixels and displays the current image source in its footer. Digital enlargement can make pixels easier to inspect, but does not create additional detail. While a new source window loads, the loupe uses the available overview or detail tile.

In **Review & Group**, select one row, choose a matching criterion and click **Select matching**. Matching and bulk selection are restricted to visible results under the active filters. The review preview starts at the operational boundary and supports drag-to-pan, zoom and separate rotation. PNG and PDF maps frame the boundary independently of screen zoom, with outside-boundary QA context where present. **North-up map exports** is available in Generate Report and Advanced Mode. Exports request a source window capped at 4096 pixels on its longer side and use the overview if it cannot be read.

The hosted demo discovers files by extension each time it loads. Replace the old files in the GitHub demo folder with one approved training package and wait for GitHub Pages to publish it. Mixed-case extensions and arbitrary names are supported for imagery, world files, control CSV, processing PDF and TALOS project files. The supported approval metadata convention is `Survey_Info.json`. Hosted packages always remain training data even when companion files contain approval information.

1. Open TALOS Land Survey and choose **Load Demo Data**. Confirm the training banner and visible imagery.
2. Expand **Advanced / survey QA** to review the map registration, source files and processing report. Record which control and registration files were supplied.
3. Expand **Survey details and review**. Record operator, reviewer, boundary provenance and a limitation such as “training boundary interpreted from imagery”.
4. Choose a classification to start drawing. Click the corners, close at the first vertex or choose **Finish drawing**. Use **Select / edit** to drag a corner.
5. Use **Land reconciliation** to review the net operational area, exclusions, classified area, gaps and overlaps. Save your project locally.
6. Use **Measurement Review** to edit the schedule, then return to the survey workspace to export the map, CSV and PDF.

## Exercises and assessment

| Exercise | Do this | Assess the result |
|---|---|---|
| Draw and classify | Draw a practice boundary around a manageable part of the image as **Total operational land**. Digitise a building footprint, a paved area and a line classified as **Fencing**. Add a custom point annotation. | Three areas, one line and one point appear. Area is in m², length in m, and the point has BNG easting and northing. |
| Snapping and tracing | With Snap on, place a second feature near a corner, then onto the middle of an edge. Choose **Trace boundary** and click two points on the same ring. Repeat in reverse. Use Shift for the longer route. | The snap indicator identifies a vertex or edge. Traced paths follow the underlying boundary in the chosen direction. Check a shared join by zooming in. |
| Reconcile land | Introduce a small overlap and a parcel outside the practice boundary. Add an exclusion. Select a suitable area classification and run **Fill remaining land**. | Overlap and outside land are flagged before and after fill. The gap becomes zero after fill. Inspect any disconnected fill regions and holes. |
| Review and group | Select two areas in Measurement Review, assign a group name and edit each surface. Rename the group, collapse it, expand it and zoom to selection. Save, reopen against the same demo, and confirm the grouping. | The preview shows only selected visible geometry. Each polygon remains editable. Group sums can differ from unique operational area. |
| Report | Export clean and annotated PNG, CSV and PDF. | Training notice appears on both maps and in the report. The annotated output has IDs, grid north and a scale. Match IDs to the schedule and check the report type, operator, reviewer and limitations. |

Use the [synthetic BNG fixture and reference results](../qa/v0.4.2-browser-results.md) to assess measurements independently of interpretation. Its reference boundary is exactly 10,000 m². Before fill, the expected overlap is 100 m², the gap is 7,900 m² and 1,200 m² lies outside. The public imagery exercise has no fixed numerical pass mark. Compare the geometry with the intended features and check the units, reconciliation and metadata.

A learner's completed demo project can be reused as an interpreted reference against the same source package. Keep the original imagery and optional companion files with it, since reopening checks their fingerprints. Dataset maintainers should see [the demo folder guide](../demo/README.md).

## Head Office reference project

Download [head-office-reference.talos.json](head-office-reference.talos.json). Load the Head Office demo, expand **Advanced / survey QA**, then open the file with **Reopen project**. The practice boundary is 1,210.13 m². The interpreted building footprint is 689.34 m² and the illustrative remaining area is 520.79 m², with a hole around the building. The last two features form the **Training coverage** group. The project is tied to the 6 November 2026 demo imagery and its matching TFW and processing report.

# TALOS Land Survey V0.1

Browser-only survey measurement workspace. Design reference: WestMidlandsInterchange/planner/v2.css and v2.js (navy/cyan TALOS palette, canvas navigation and editable objects). No confidential imagery or RTK data is included.

## Workflow
1. Open the deployed application. Import a north-up EPSG:27700 GeoTIFF, or select a TIFF then its BNG TFW. Rotated imagery and other CRSs must first be reprojected in GIS software.
2. Import an Emlid CSV with Easting, Northing and optional Name/Point ID columns. Coordinates are assumed BNG metres; latitude/longitude CSVs are not accepted.
3. Draw areas, lines or annotations; finish each drawing. Custom classification names are stored with features.
4. Select a feature in Edit geometry to rename/reclassify it, change colour, edit its BNG vertices, or drag vertices using the edit tool. Coordinate editing can add/remove vertices.
5. Export clean or annotated viewport PNG, CSV schedule, or Print/PDF report (choose Save as PDF in browser).
6. Save editable project JSON locally. Reopening requires the matching source TIFF and, where applicable, TFW first. Project files contain coordinates and control points; handle them as survey data.

## Scope and outstanding issues
- Grid lengths and plan areas only. No slope/ground-scale correction, topology repair, overlap subtraction or certified accuracy statement.
- No independent control residual analysis. Verify CRS and ground control before relying on measurements.
- North-up BNG only; no rotated TFW, reprojection, CAD export or automatic RTK calibration.
- Preview is reduced to a maximum 4096 pixels on the longest side; PNG exports use the current canvas viewport, not full source resolution.
- TIFF library is loaded from pinned jsDelivr URL; first load needs internet. No imagery or CSV data is transmitted by application code.
- Very large TIFFs can exceed browser memory. Test representative datasets before operational use.
- Undo is limited to draft vertices / last feature; geometry edits do not have history.
- PDF uses browser printing. Browser-specific layout, download handling, TIFF decoding and drag interaction still require interactive verification.

## Validation status
Source review completed for BNG pixel-centre TFW offset, shifted-origin shoelace area calculation, Euclidean line lengths, project geometry validation and safe text rendering. No confidential fixtures were used. The connected computer became unavailable during implementation; browser/runtime and real-file end-to-end testing could not be completed in this session. GitHub deployment checks are recorded separately in the delivery response. V0.1 should be treated as an evaluation build pending those checks.

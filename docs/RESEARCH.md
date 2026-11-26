# Domain research for PermitDesk

Reviewed on 26 November 2026, before application implementation. The supplied assignment is the product specification; these sources inform its presentation and the decisions left open by the brief. Product and form research began before the first scaffold commit. No claim is made that this demonstration is a certified plant safety system.

## What a CMMS contributes

A computerized maintenance management system connects equipment records with maintenance requests, assigned work, inspections, parts and completion history. A PTW module controls whether a hazardous maintenance job may proceed. Its primary record is a time-bound authorization, not merely a task completion flag.

The people using this module have different responsibilities: a contractor supervisor describes work, the area owner controls the production interface, the safety officer checks precautions and conditions, and the administrator maintains the people and asset hierarchy.

## Opmaint site review

| Source reviewed | Relevant observation | Applied decision |
| --- | --- | --- |
| [Main product site](https://www.opmaint.com/) | Focuses on adoption by maintenance teams on the plant floor. | Open straight into an operational permit register with a separate phone view. |
| [Products overview](https://www.opmaint.com/products/) | Connects planning, inspections, parts, cost and asset history. | Link permits to equipment and allow a work-order reference; do not build a second CMMS. |
| [Work orders](https://www.opmaint.com/products/work-order-management/) | Tracks requests through ownership and sign-off against equipment. | Make requester, performing team and handback responsibilities explicit. |
| [Asset management](https://www.opmaint.com/products/asset-management/) | Equipment hierarchy and history are central; QR supports field access. | Plant > area > equipment selection; persistent equipment tags; authenticated QR route. |
| [Preventive maintenance](https://www.opmaint.com/products/preventive-maintenance/) | Maintenance work follows asset schedules and operating context. | Defined validity windows, rather than arbitrary task due dates. |
| [Meters and readings](https://www.opmaint.com/products/meters-readings/) | Readings are captured at the asset and checked against thresholds. | Label atmospheric measurements with units and test times; enforce freshness at activation. |
| [Inspection checklists](https://www.opmaint.com/products/checklist-inspection/) | Inspection findings need a documented response. | Require explicit precautions and preserve their revision with approvals. |
| [Parts and inventory](https://www.opmaint.com/products/parts-inventory/) | Inventory belongs to the wider maintenance workflow. | Keep it outside this assignment; no empty inventory navigation. |
| [Reporting](https://www.opmaint.com/products/reporting-analytics/) | Reporting depends on records captured during work. | Audit and work records are written during the action, not reconstructed in the browser. |
| [Manufacturing](https://www.opmaint.com/solutions/manufacturing-overview/) | Equipment availability and crew accountability matter on the shop floor. | Seed realistic equipment and dangerous jobs, rather than generic todo items. |
| [Chemicals](https://www.opmaint.com/solutions/chemicals/) | Process equipment checks and searchable history support operating reviews. | Include energy isolation, atmospheric checks and a readable decision timeline. |
| [Food and beverage](https://www.opmaint.com/solutions/food-and-beverage/) | Sanitation-linked procedures and maintenance documentation matter. | Separate job completion from an inspected, clean handback. |
| [Building materials](https://www.opmaint.com/solutions/building-materials/), [automotive](https://www.opmaint.com/solutions/automotive/), [facilities](https://www.opmaint.com/solutions/facility-management/) | Different industries retain the same need for equipment, work and inspections. | Keep a reusable permit core and type definitions instead of four industry-specific forms. |
| [Education](https://www.opmaint.com/solutions/education-and-schools/), [property](https://www.opmaint.com/solutions/property-management/), [agriculture](https://www.opmaint.com/solutions/agriculture/) | Location context varies outside a factory. | Model the location hierarchy relationally rather than embedding names in a free-text task. |
| [Pricing](https://www.opmaint.com/pricing/) | The reviewed pricing route redirected to a main-site pricing section; figures differ across pages. | Avoid repeating pricing claims. Billing and multi-tenancy are explicitly excluded. |
| [Blog index](https://www.opmaint.com/blog/), [SafetyCulture comparison](https://www.opmaint.com/blog/safetyculture-alternatives/) | Distinguishes standalone inspections from maintenance connected to assets and corrective work. | A permit must be connected to equipment and work records, with enforceable authorization. |
| [Case studies](https://www.opmaint.com/case-studies/), [procedure hub](https://www.opmaint.com/resources/procedures/) | Emphasizes repeatable procedures and records across plant operations. | Shared precautions, consistent field units, and immutable histories. |
| [API overview](https://www.opmaint.com/docs/api/), [company](https://www.opmaint.com/about/), [careers](https://www.opmaint.com/careers/), [help](https://www.opmaint.com/help/) | Supplies wider product and team context. | Implement a module that can be demonstrated as part of maintenance operations. |

Some deeper blog routes and the tools page could not be retrieved by the research tool. Their contents are not assumed. The accessible blog index and full comparison article were reviewed instead.

## Real permit forms

1. [Cal/OSHA Confined Space Guide, Attachment A: hot-work permit](https://dir.ca.gov/dosh/dosh_publications/confspa.pdf), printed page 52. This form groups workers, fire watch, hazards, isolation, emergency equipment and special precautions around issue and expiry times. Applied: named fire watch, work boundaries, isolation and explicit expiry. Its sample post-work watch differs from other forms, reinforcing that watch duration is a site policy rather than a universal constant.
2. [OSHA Appendix D-1: confined-space entry permit](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.146AppD). Separates site/space identification, standby personnel, atmospheric checks and their times, isolation, ventilation, communications, rescue and authorization. Applied: space ID, attendant, rescue plan, timestamped readings and an entry/exit register.
3. [OSHA Appendix D-2: entry permit](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.146AppD). Uses a bounded eight-hour example and repeated monitoring records, with a named gas tester and entrants. Applied: explicit initial shift limit, tester attribution, fresh measurements before activation, and a visible work window.

The [Stanford-hosted hot-work form](https://ehs-library.stanford.edu/wp-content/uploads/Hot-Work-Permits.pdf) was also found in indexed results, which emphasize post-work fire watch and final inspection. A direct PDF fetch failed, so it is supplementary context, not a claim of full visual inspection.

## Resulting safety decisions

- Authorization requires two independent roles and a particular content revision. Any submitted scope edit returns the permit to review.
- The clock continues during suspension. Expiry never makes a permit reusable.
- Completion and area handback are separate states.
- A confined-space evacuation exit can be recorded after suspension or expiry. This is accounting for a person leaving, not permission to continue work.
- Hot work and confined-space jobs can interact across adjacent equipment. Conflict warnings use the shared area and overlapping windows.
- Demo atmospheric limits are intentionally explicit: O2 19.5-23.5%, LEL 0%, H2S below 10 ppm and CO below 25 ppm. These are demonstration site rules, not a claim that one threshold set covers every industry or jurisdiction.
- The audit records the decision as it happens, including who acted, the server time and the before/after values. It is not assembled from mutable client history.

import { ShieldCheck } from "lucide-react";
export default function Page() {
  return (
    <article className="guide-page">
      <div className="eyebrow">FIELD GUIDE</div>
      <h1>Before work starts</h1>
      <p className="lede">
        A permit authorizes a specific job, at a specific place, for a specific
        time. Approval alone does not start the work.
      </p>
      <div className="guide-grid">
        {[
          [
            "Request",
            "Describe the work, select the exact equipment, set the shift window and record hazards, PPE and precautions. Save a draft whenever you need to stop.",
          ],
          [
            "Authorize",
            "The area owner and safety officer independently review the same revision. A person cannot approve their own permit. Editing a submitted permit requires both approvals again.",
          ],
          [
            "Activate",
            "The requester starts the permit after both approvals and only inside the time window. Gas-dependent permits require a test within the preceding 60 minutes.",
          ],
          [
            "Stop and reassess",
            "If conditions change, contact the safety officer to suspend the permit immediately. An expired permit cannot be restarted. Record evacuation exits even after work has stopped.",
          ],
          [
            "Complete and hand back",
            "Record completion notes and account for everyone who entered a confined space. Safety verifies the area is clean and equipment has been safely handed back.",
          ],
          [
            "Extend deliberately",
            "Before expiry, request one or two additional hours with a reason. Safety must approve before the existing window ends. The cumulative cap is four hours.",
          ],
        ].map(([title, body]) => (
          <section className="panel" key={title}>
            <ShieldCheck size={22} />
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
      <section className="panel guide-policy">
        <h2>Demo site policy</h2>
        <p>
          Times are shown in India Standard Time. Initial windows are limited to
          eight hours. Demonstration gas limits are O₂ 19.5–23.5%, LEL 0%, H₂S
          below 10 ppm and CO below 25 ppm. Actual plant limits and procedures
          require site-specific configuration and safety review.
        </p>
      </section>
    </article>
  );
}

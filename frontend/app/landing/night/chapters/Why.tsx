// Chapter 3: the one question Bubbles is for, answered on the page with sample data.
import { WhyCard } from "../../WhyCard";
import { LEDE } from "../../data";

export function Why() {
  return (
    <section id="why" data-ch="why" data-beat="why" data-pose="0,0,8,0,1" data-pose-m="0,0,10,0,1" className="ld-ch ld-why ld-gut" aria-labelledby="ld-h-why">
      <div className="ld-why-copy">
        <p className="ld-kick ld-mono">The question it answers</p>
        <h2 id="ld-h-why" className="ld-disp">
          Why do I feel <span className="ld-pk">like this</span> today?
        </h2>
        <p className="ld-sub">{LEDE}</p>
      </div>
      <WhyCard />
    </section>
  );
}

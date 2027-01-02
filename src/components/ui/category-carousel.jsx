// Adapted from the "Featured Cities Carousel": same layout, plain JSX, cards select a category
import { useRef, useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './category-carousel.css';

const COPY = [
  [/^(featured|unggulan)$/i, 'featured', 'The hand-picked favorites. Start here if you only have a minute.'],
  [/^(web inspiration|inspirasi web)$/i, 'web', 'Sites worth stealing ideas from. Politely, of course.'],
  [/^development$/i, 'dev', 'Docs, code and tools for building things that work.'],
  [/^(design|desain) & type$/i, 'design', 'Fonts, layouts and colors for people who notice kerning.'],
  [/^(productivity|produktivitas)$/i, 'work', 'Plan it, track it, actually finish it.'],
  [/^(reading & learning|bacaan & belajar)$/i, 'read', 'Long reads and lessons for a slow afternoon.'],
];

export function CategoryCarousel({ groups, active, onSelect }) {
  const track = useRef(null);
  const drag = useRef({ down: false, moved: false, x: 0, left: 0 });
  const [edge, setEdge] = useState({ start: true, end: false });

  const sync = () => {
    const t = track.current;
    setEdge({ start: t.scrollLeft <= 2, end: t.scrollLeft >= t.scrollWidth - t.clientWidth - 2 });
  };
  useEffect(() => {
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(track.current);
    return () => observer.disconnect();
  }, [groups.length]);

  const go = (dir) => track.current.scrollBy({ left: dir * 288, behavior: 'smooth' });

  const onDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { down: true, moved: false, x: e.clientX, left: track.current.scrollLeft };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d.down) return;
    if (!d.moved && Math.abs(e.clientX - d.x) > 4) {
      d.moved = true;
      track.current.setPointerCapture(e.pointerId);
      track.current.dataset.drag = 'true';
    }
    if (d.moved) track.current.scrollLeft = d.left - (e.clientX - d.x);
  };
  const onUp = () => {
    drag.current.down = false;
    track.current.dataset.drag = 'false';
  };

  return (
    <section className="cat-carousel" aria-label="Categories">
      <div className="cat-head">
        <div>
          <h2>Categories</h2>
          <p>Pick a card to see its links.</p>
        </div>
        <div className="cat-arrows">
          <button type="button" aria-label="Previous category" disabled={edge.start} onClick={() => go(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label="Next category" disabled={edge.end} onClick={() => go(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div
        ref={track}
        className="cat-track"
        onScroll={sync}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {groups.map((group) => {
          const [, image, blurb] = COPY.find(([re]) => re.test(group.name)) || [];
          return (
            <button
              key={group.id}
              type="button"
              className={`cat-card ${image ? '' : 'cat-plain'}`}
              aria-pressed={active === group.id}
              onClick={() => !drag.current.moved && onSelect(group.id)}
              onKeyDown={() => (drag.current.moved = false)}
            >
              <span className="cat-name">{group.name}</span>
              {blurb && <span className="cat-blurb">{blurb}</span>}
              <span className="cat-count">{group.count} links</span>
              {image && <img src={`/categories/${image}.svg`} alt="" draggable={false} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

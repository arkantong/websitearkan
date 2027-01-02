import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PreviewImage } from './PreviewImage';
import { motion, useMotionValue, useSpring, useTransform, useMotionTemplate, useReducedMotion } from 'motion/react';

// Comet Card by Aceternity UI, ported from TypeScript + Tailwind to JSX + CSS
function CometCard({ rotateDepth = 17.5, translateDepth = 20, children }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x);
  const sy = useSpring(y);
  const range = [-0.5, 0.5];
  const rotateX = useTransform(sy, range, [`-${rotateDepth}deg`, `${rotateDepth}deg`]);
  const rotateY = useTransform(sx, range, [`${rotateDepth}deg`, `-${rotateDepth}deg`]);
  const translateX = useTransform(sx, range, [`-${translateDepth}px`, `${translateDepth}px`]);
  const translateY = useTransform(sy, range, [`${translateDepth}px`, `-${translateDepth}px`]);
  const glareX = useTransform(sx, range, [0, 100]);
  const glareY = useTransform(sy, range, [0, 100]);
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255, 255, 255, 0.9) 10%, rgba(255, 255, 255, 0.75) 20%, rgba(255, 255, 255, 0) 80%)`;

  const move = (e) => {
    if (reduce || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    x.set((e.clientX - r.left) / r.width - 0.5);
    y.set((e.clientY - r.top) / r.height - 0.5);
  };
  const leave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <div className="comet-wrap">
      <motion.div
        ref={ref}
        className="comet-card"
        onMouseMove={move}
        onMouseLeave={leave}
        style={{ rotateX, rotateY, translateX, translateY }}
        whileHover={reduce ? undefined : { scale: 1.05, z: 50, transition: { duration: 0.2 } }}
      >
        {children}
        <motion.div className="comet-glare" style={{ background: glare }} />
      </motion.div>
    </div>
  );
}

export function LinkDetail({ link, categoryName, onOpen, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="detail-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <CometCard>
        <div className="detail-body" role="dialog" aria-modal="true" aria-label={link.title}>
          <button type="button" className="detail-close" onClick={onClose} autoFocus>
            Close
          </button>
          <PreviewImage link={link} className="detail-image" />
          <span className="detail-meta">{categoryName}</span>
          <h3>{link.title}</h3>
          <span className="detail-meta">{link.url}</span>
          {link.shortDescription && <p>{link.shortDescription}</p>}
          {link.description && <p className="detail-long">{link.description}</p>}
          {link.tags?.length > 0 && <span className="detail-meta">Tags: {link.tags.join(', ')}</span>}
          <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => onOpen(link.id)}>
            Visit site
          </a>
        </div>
      </CometCard>
    </div>,
    document.body
  );
}

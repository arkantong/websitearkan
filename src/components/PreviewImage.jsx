// key on the URL so a changed link loads its new image
export function PreviewImage({ link, className }) {
  return (
    <img
      key={link.url}
      className={className}
      src={`/api/links/${encodeURIComponent(link.id)}/image?u=${encodeURIComponent(link.url)}`}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={(e) => {
        e.currentTarget.style.display = 'none';
      }}
    />
  );
}

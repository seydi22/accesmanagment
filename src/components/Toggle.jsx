export function Toggle({ on, label, description, onChange }) {
  return (
    <button type="button" className={`toggle-row${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)}>
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {description ? <span className="toggle-desc">{description}</span> : null}
      </span>
      <span className="switch" aria-hidden="true">
        <span className="knob" />
      </span>
    </button>
  )
}

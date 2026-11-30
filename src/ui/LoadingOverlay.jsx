export default function LoadingOverlay({ done }) {
  return (
    <div className={`boot-overlay ${done ? 'is-done' : ''}`} aria-hidden={done}>
      <div className="boot-inner">
        <span className="boot-ring" aria-hidden="true" />
        <h2>正在构建 DreHood 世界</h2>
        <p>加载星空、粒子层与核心几何体…</p>
        <div className="boot-bar" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  )
}

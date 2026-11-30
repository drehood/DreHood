import { Component } from 'react'

/**
 * 3D 场景的错误边界：WebGL 不可用 / 渲染异常时给出明确提示，而不是黑屏。
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    // 让上层知道 3D 已失败，从而收起加载遮罩、露出兜底界面
    this.props.onError?.(error)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="world-fallback">
          <div className="world-fallback-card">
            <h2>3D 世界加载失败</h2>
            <p>
              当前浏览器可能不支持 WebGL，或 GPU 资源不足。可尝试更新浏览器、关闭其他占用显存的标签页后重试。
            </p>
            <p className="world-fallback-detail">{this.state.error?.message}</p>
            <button type="button" onClick={() => window.location.reload()}>
              重新加载
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

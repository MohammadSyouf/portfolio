import { Component, type ReactNode } from 'react'

/** Renders `fallback` if a child throws (a missing model, a lost GL context). */
export default class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

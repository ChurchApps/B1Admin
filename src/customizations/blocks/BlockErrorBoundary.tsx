import React from "react";

/** Keeps one broken block (bad data, a renderer bug) from taking the page down with it. */
export class BlockErrorBoundary extends React.Component<{ children: React.ReactNode; label?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn("Customization block failed to render" + (this.props.label ? ` (${this.props.label})` : ""), error); }
  render() { return this.state.failed ? null : this.props.children; }
}

import { Component, type ReactNode } from "react";

/* An optional part of the shared chrome (the comments, the Zeus button, the
   quick search, the side menus...) sits beside the page in the root route.
   An error thrown while one renders, or in one of its effects, would
   otherwise reach the root route's own boundary, which takes the place of
   the whole document (the page included). Here the part alone steps aside,
   as it does when its chunk cannot be fetched (optionalLazy), and the page
   stays. `resetKey` lets a part try again on the next page. */
type Props = { children: ReactNode; resetKey?: string };
type State = { failed: boolean; resetKey?: string };

export class OptionalPartBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey
      ? { failed: false, resetKey: props.resetKey }
      : null;
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

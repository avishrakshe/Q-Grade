import { ViewTransition } from "react";

/** Templates re-mount on every navigation, so each page fades/rises in (see globals.css .page-in/.page-out). */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}

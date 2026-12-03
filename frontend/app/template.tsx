// A template (unlike a layout) is re-created on every navigation, so each page eases in.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="anim-rise">{children}</div>;
}

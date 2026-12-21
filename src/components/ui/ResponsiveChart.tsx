import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Chart } from "react-google-charts";

// Google Charts measures its SVG when drawn. Redraw on panel changes too, including sidebar toggles.
export function ResponsiveChart(props: ComponentProps<typeof Chart>) {
  const panel = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={panel} style={{ width: "100%", minWidth: 0 }}>
      {width > 0 && <Chart key={width} {...props} width={width} />}
    </div>
  );
}

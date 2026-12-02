import React from "react";
import type { SlotBlock } from "@churchapps/customizations";
import type { BlockLayout } from "./BlockContext";

// The block renderers (display widgets, inputs, actions, forms) load only when a screen actually has blocks to show,
// so churches without customizations never download them.
const RenderBlocksImpl = React.lazy(() => import("./BlockRenderer").then((m) => ({ default: m.RenderBlocks })));

/** RenderBlocks, loaded on first use. Renders nothing while the renderer chunk loads. */
export const LazyRenderBlocks: React.FC<{ blocks: SlotBlock[]; layout?: BlockLayout }> = (props) => (
  <React.Suspense fallback={null}>
    <RenderBlocksImpl {...props} />
  </React.Suspense>
);

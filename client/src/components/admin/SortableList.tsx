import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, GripVertical } from "lucide-react";

type SortableListProps<T extends { id: string }> = {
  items: T[];
  onReorder: (orderedIds: string[]) => void | Promise<void>;
  renderItem: (item: T, index: number) => React.ReactNode;
  className?: string;
  /** "grid" shows small tiles that are dragged by any part, for photos. */
  layout?: "list" | "grid";
};

/** How close to the top or bottom of the screen a drag starts to scroll. */
const EDGE = 130;
/** Pixels per second right at the edge. */
const MAX_SPEED = 1600;

/** The box that scrolls around the list, or the page. Boxes taller than the screen scroll with the page. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.clientHeight <= window.innerHeight && p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return document.documentElement;
}

/** Where the dragged item belongs for this pointer position, or its own place. */
function targetIndex(tiles: HTMLElement[], current: number, x: number, y: number, grid: boolean): number {
  const boxes = tiles.map((tile) => tile.getBoundingClientRect());
  if (grid) {
    const over = boxes.findIndex((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
    return over < 0 ? current : over;
  }
  const middle = (i: number) => (boxes[i].top + boxes[i].bottom) / 2;
  let to = current;
  while (to + 1 < boxes.length && y > middle(to + 1)) to++;
  if (to === current) while (to > 0 && y < middle(to - 1)) to--;
  return to;
}

/**
 * A list to put in order: drag (the page scrolls near its top and bottom edge, and the wheel works
 * too), use the arrows, or type a position. Esc cancels a drag.
 */
export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  renderItem,
  className,
  layout = "list",
}: SortableListProps<T>) {
  const grid = layout === "grid";
  const root = useRef<HTMLDivElement>(null);
  /** The order on screen while it differs from `items`: during a drag and until it is saved. */
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const orderRef = useRef<string[]>([]);
  const change = useRef(0);
  const stopDrag = useRef<(() => void) | null>(null);

  const byId = new Map(items.map((item) => [item.id, item]));
  const shown = order
    ? [...order.flatMap((id) => byId.get(id) ?? []), ...items.filter((item) => !order.includes(item.id))]
    : items;
  useLayoutEffect(() => {
    orderRef.current = shown.map((item) => item.id);
  });
  useEffect(() => () => stopDrag.current?.(), []);

  const save = async (ids: string[]) => {
    const mine = ++change.current;
    setOrder(ids);
    try {
      await onReorder(ids);
    } finally {
      // A newer change keeps its own order on screen.
      if (mine === change.current) setOrder(null);
    }
  };

  const moveTo = (from: number, to: number) => {
    const target = Math.max(0, Math.min(shown.length - 1, to));
    if (target === from) return;
    const ids = shown.map((item) => item.id);
    ids.splice(target, 0, ...ids.splice(from, 1));
    void save(ids);
  };

  const startDrag = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, input, textarea, select, a")) return;
    e.preventDefault();
    stopDrag.current?.();
    change.current++;
    const before = orderRef.current;
    const scroller = scrollerOf(root.current!);
    const pointer = { x: e.clientX, y: e.clientY };
    const start = { ...pointer };
    let moved = false;
    let frame = 0;
    let last = performance.now();

    const tick = () => {
      const now = performance.now();
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      frame = requestAnimationFrame(tick);
      moved ||= Math.hypot(pointer.x - start.x, pointer.y - start.y) > 4;
      if (!moved) return;

      const page = scroller === document.documentElement;
      const box = scroller.getBoundingClientRect();
      const top = page ? 0 : Math.max(0, box.top);
      const bottom = page ? window.innerHeight : Math.min(window.innerHeight, box.bottom);
      const over = pointer.y < top + EDGE ? pointer.y - top - EDGE : Math.max(0, pointer.y - bottom + EDGE);
      if (over) {
        const step = Math.sign(over) * Math.ceil(Math.min(1, Math.abs(over) / EDGE) ** 1.5 * MAX_SPEED * seconds);
        scroller.scrollBy({ top: step, behavior: "instant" });
      }

      const tiles = [...root.current!.children] as HTMLElement[];
      const from = tiles.findIndex((tile) => tile.dataset.id === id);
      const ids = orderRef.current;
      if (from < 0 || ids[from] !== id) return;
      const to = targetIndex(tiles, from, pointer.x, pointer.y, grid);
      if (to === from) return;
      const next = [...ids];
      next.splice(to, 0, ...next.splice(from, 1));
      setOrder(next);
    };

    const onMove = (ev: PointerEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
    };
    const finish = (keep: boolean) => {
      stopDrag.current?.();
      const ids = orderRef.current;
      if (keep && ids.join() !== before.join()) void save(ids);
      else setOrder(null);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && finish(false);
    stopDrag.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      document.body.style.cursor = "";
      stopDrag.current = null;
      setDragId(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    document.body.style.cursor = "grabbing";
    setDragId(id);
    frame = requestAnimationFrame(tick);
  };

  const controls = (index: number) => (
    <div className="flex shrink-0 items-center">
      <input
        key={index}
        defaultValue={index + 1}
        inputMode="numeric"
        aria-label={`Position ${index + 1}. Type another number to move it there`}
        title="Type a position and press Enter"
        className="w-11 rounded-md border border-zinc-700 bg-zinc-950 px-1 py-1 text-center text-sm tabular-nums text-zinc-200 focus:border-[var(--cyan)] focus:outline-none"
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
        onBlur={(e) => {
          const wanted = parseInt(e.currentTarget.value, 10);
          e.currentTarget.value = String(index + 1);
          if (wanted > 0) moveTo(index, wanted - 1);
        }}
      />
      {[
        { label: "Move to the top", Icon: ArrowUpToLine, to: 0 },
        { label: "Move up", Icon: ArrowUp, to: index - 1 },
        { label: "Move down", Icon: ArrowDown, to: index + 1 },
        { label: "Move to the bottom", Icon: ArrowDownToLine, to: shown.length - 1 },
      ].map(({ label, Icon, to }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          disabled={to < 0 || to >= shown.length || to === index}
          onClick={() => moveTo(index, to)}
          className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-25"
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={root}
      onDragStart={(e) => e.preventDefault()}
      className={className ?? (grid ? "grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3" : "space-y-2")}
    >
      {shown.map((item, index) => {
        const dragging = dragId === item.id;
        const frame = `rounded-lg border transition-colors ${
          dragging ? "border-[var(--cyan)] bg-[rgba(9,247,223,0.1)]" : "border-zinc-800"
        } ${dragId ? "select-none" : ""}`;
        return grid ? (
          <div
            key={item.id}
            data-id={item.id}
            onPointerDown={(e) => e.pointerType !== "touch" && startDrag(e, item.id)}
            className={`${frame} flex cursor-grab flex-col overflow-hidden bg-zinc-950 active:cursor-grabbing`}
          >
            <div className="min-w-0 flex-1">{renderItem(item, index)}</div>
            <div className="flex justify-center border-t border-zinc-800 py-1">{controls(index)}</div>
          </div>
        ) : (
          <div key={item.id} data-id={item.id} className={`${frame} flex items-center gap-3 px-3 py-2.5`}>
            <span
              onPointerDown={(e) => startDrag(e, item.id)}
              className="-my-1 shrink-0 cursor-grab touch-none self-stretch py-1 pr-1 text-zinc-500 hover:text-zinc-200 active:cursor-grabbing"
              title="Drag to reorder"
            >
              <span className="flex h-full items-center">
                <GripVertical className="h-6 w-6" />
              </span>
            </span>
            <div className="min-w-0 flex-1">{renderItem(item, index)}</div>
            {controls(index)}
          </div>
        );
      })}
    </div>
  );
}

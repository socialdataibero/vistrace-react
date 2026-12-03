"use client";

import Modal from "./Modal";
import { buildShortcutSections, modifierKey, MOUSE_GESTURES, type ShortcutItem } from "@/lib/shortcutCatalog";

interface Props {
  onClose: () => void;
}

function ShortcutList({ title, items }: { title: string; items: ShortcutItem[] }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase text-gray-500">{title}</h3>
      <dl className="space-y-1.5">
        {items.map((item) => (
          <div key={item.keys} className="flex items-center justify-between gap-3">
            <dt className="text-xs text-gray-700">{item.desc}</dt>
            <dd>
              <kbd className="rounded border border-gray-200 bg-gray-100 px-2 py-0.5 font-mono text-[11px] text-gray-700">{item.keys}</kbd>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function ShortcutsModal({ onClose }: Props) {
  const sections = buildShortcutSections(modifierKey());
  return (
    <Modal title="Atajos de teclado" onClose={onClose}>
      <div className="space-y-4 p-4">
        {sections.map((section) => (
          <ShortcutList key={section.title} title={section.title} items={section.items} />
        ))}
        <ShortcutList title="Con el ratón o el trackpad" items={MOUSE_GESTURES} />
      </div>
    </Modal>
  );
}

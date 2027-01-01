import { useLayoutEffect, useRef } from "react";
import type { TablerIcon } from "@tabler/icons-react";
import { Icon } from "../icon/Icon";
import "./Tabs.css";

interface Tab<T extends string> {
  id: T;
  label: string;
  /** Replaces the label where the tabs become a bottom bar. */
  shortLabel: string;
  icon: TablerIcon;
}

interface TabsProps<T extends string> {
  tabs: Array<Tab<T>>;
  activeTab: T;
  onTabChange: (id: T) => void;
}

export function Tabs<T extends string>({ tabs, activeTab, onTabChange }: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);

  // Positions the underline under the active tab; re-measured on resize and
  // once web fonts load, since both change the tab widths.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const place = () => {
      const active = list.querySelector<HTMLElement>(".tabs__tab--active");
      if (!active) return;
      list.style.setProperty("--indicator-x", `${active.offsetLeft}px`);
      list.style.setProperty("--indicator-w", `${active.offsetWidth}px`);
    };
    place();
    list
      .querySelector(".tabs__tab--active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeTab]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();

    const current = tabs.findIndex(t => t.id === activeTab);
    let next = current;
    if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;

    onTabChange(tabs[next].id);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>(".tabs__tab");
    buttons?.[next]?.focus();
  };

  return (
    <div className="tabs" role="tablist" ref={listRef} onKeyDown={handleKeyDown}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls={`tabpanel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            className={`tabs__tab${isActive ? " tabs__tab--active" : ""}`}
            onClick={() => onTabChange(tab.id)}
          >
            <Icon icon={tab.icon} size={22} className="tabs__icon" />
            <span className="tabs__label">{tab.label}</span>
            <span className="tabs__short-label">{tab.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

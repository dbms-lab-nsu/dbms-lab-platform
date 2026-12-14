"use client";

import { createElement, type ReactNode } from "react";
import styles from "./content.module.css";

const allowedTags = new Set([
  "p", "ul", "ol", "li", "pre", "code", "strong", "em", "br",
]);

const excludedTags = new Set([
  "script", "style", "iframe", "object", "embed", "template",
  "svg", "math", "noscript",
]);

function renderNode(node: Node, index: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const tag = (node as Element).localName.toLowerCase();
  if (excludedTags.has(tag)) return null;

  const children = Array.from(node.childNodes, renderNode);
  if (!allowedTags.has(tag)) return children;
  if (tag === "br") return createElement("br", { key: index });

  return createElement(tag, { key: index }, children);
}

export default function LessonMaterial({ content }: { content: string }) {
  if (!content.trim()) {
    return <p className={styles.material}>Материал урока пока не добавлен.</p>;
  }

  const template = document.createElement("template");
  template.innerHTML = content;

  return (
    <div className={styles.material}>
      {Array.from(template.content.childNodes, renderNode)}
    </div>
  );
}

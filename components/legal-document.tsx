import React from "react";
import styles from "./legal-document.module.css";

type LegalDocumentProps = {
  title: string;
  content: string;
  effectiveDate: string;
  privacyPolicyHref?: string;
  studio?: { name: string; href: string };
};

function inlineText(line: string) {
  return line.split(/\*\*([^*]+)\*\*/g).map((part, index) =>
    index % 2 ? <strong key={index}>{part}</strong> : part
  );
}

export function LegalDocument({ title, content, effectiveDate, privacyPolicyHref, studio }: LegalDocumentProps) {
  const text = content.replace(/\r\n/g, "\n").replace(/^# [^\n]+\n+/, "");
  const embeddedDate = text.match(/^\*\*Effective date:\s*(.+?)\*\*[ \t]*(?:\n+|$)/i);
  const body = embeddedDate ? text.slice(embeddedDate[0].length) : text;
  const blocks = body.replace(/^(## [^\n]+)\n(?!\n)/gm, "$1\n\n").trim().split(/\n\n+/);
  const document = (
    <article className={studio ? styles.document : styles.preview}>
      <header className={styles.header}>
        {studio && <a className={styles.studioLink} href={studio.href}>{studio.name}</a>}
        {studio ? <h1>{title}</h1> : <h3>{title}</h3>}
        <p className={styles.date}>Effective date: {embeddedDate?.[1] ?? effectiveDate}</p>
      </header>
      <div className={styles.body}>
        {blocks.filter(Boolean).map((block, index) => {
          const lines = block.split("\n");
          if (lines.length === 1 && block.startsWith("## ")) {
            const Heading = studio ? "h2" : "h4";
            return <Heading key={index}>{inlineText(block.slice(3))}</Heading>;
          }
          if (lines.every(line => line.startsWith("- "))) {
            return <ul key={index}>{lines.map((line, i) => <li key={i}>{inlineText(line.slice(2))}</li>)}</ul>;
          }
          return <p key={index}>{lines.map((line, i) => (
            <React.Fragment key={i}>{i > 0 && <br />}{inlineText(line.trimEnd())}</React.Fragment>
          ))}</p>;
        })}
      </div>
      {privacyPolicyHref && <footer className={styles.footer}><a href={privacyPolicyHref}>Read the Privacy Policy</a></footer>}
    </article>
  );
  return studio ? <main className={styles.page}>{document}</main> : document;
}

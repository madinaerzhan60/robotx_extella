"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, type ComponentProps } from "react";
import { useI18n } from "@/lib/i18n/provider";

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

export function FaceModeLink({ href, children, onClick, ...props }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const router = useRouter();
  const { t } = useI18n();

  if (!href.startsWith("/robot")) {
    return (
      <Link href={href} onClick={onClick} {...props}>
        {children}
      </Link>
    );
  }

  return (
    <>
      <Link
        {...props}
        href={href}
        onClick={(event) => {
          onClick?.(event);
          if (
            event.defaultPrevented ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          dialog.current?.showModal();
        }}
      >
        {children}
      </Link>
      <dialog
        ref={dialog}
        className="face-entry-dialog"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <h2 id={titleId}>{t.faceEntryTitle}</h2>
        <p id={descriptionId}>{t.faceExitHint}</p>
        <div className="actions">
          <button
            className="secondary"
            autoFocus
            onClick={() => dialog.current?.close()}
          >
            {t.cancel}
          </button>
          <button
            className="primary"
            onClick={() => {
              dialog.current?.close();
              router.push(href);
            }}
          >
            {t.openFace}
          </button>
        </div>
      </dialog>
    </>
  );
}

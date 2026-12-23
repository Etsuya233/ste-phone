import { useLayoutEffect, type ComponentPropsWithoutRef, type RefObject } from "react";

// 原生 field-sizing 与测量实现共用 CSS 中的高度上下限。
export function ComposerInput({
  ref,
  value,
  submitOnEnter = false,
  onKeyDown,
  ...props
}: Omit<ComponentPropsWithoutRef<"textarea">, "rows" | "className" | "value"> & {
  ref: RefObject<HTMLTextAreaElement | null>;
  value: string;
  /** 表单内有一个 type="submit" 按钮时启用，Shift+Enter 仍然换行。 */
  submitOnEnter?: boolean;
}) {
  useDraftHeight(ref, value);
  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      className="ios-composer-input"
      enterKeyHint={submitOnEnter ? "send" : undefined}
      {...props}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (
          !submitOnEnter ||
          event.defaultPrevented ||
          event.key !== "Enter" ||
          event.shiftKey ||
          event.nativeEvent.isComposing
        ) {
          return;
        }
        event.preventDefault();
        // 走发送按钮的原生点击，保留其禁用状态和表单校验。
        event.currentTarget
          .form!.querySelector<HTMLButtonElement>('button[type="submit"]')!
          .click();
      }}
    />
  );
}

function useDraftHeight(textarea: RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    if (!CSS.supports("field-sizing", "content")) {
      resizeDraft(textarea.current!);
    }
  }, [value, textarea]);
  useLayoutEffect(() => {
    if (CSS.supports("field-sizing", "content")) {
      return;
    }
    const element = textarea.current!;
    let width: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      // 跨过窄屏断点时，同一份草稿也会重新换行；忽略自身增高引起的回调。
      const newWidth = entry!.borderBoxSize[0]!.inlineSize;
      if (newWidth !== width) {
        width = newWidth;
        if (width > 0) {
          resizeDraft(element);
        }
      }
    });
    observer.observe(element, { box: "border-box" });
    return () => observer.disconnect();
  }, [textarea]);
}

// 高度上下限由 CSS 控制，scrollHeight 不包含边框。
function resizeDraft(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  const border = element.offsetHeight - element.clientHeight;
  element.style.height = `${element.scrollHeight + border}px`;
  element.style.overflowY = element.scrollHeight > element.clientHeight ? "auto" : "hidden";
}

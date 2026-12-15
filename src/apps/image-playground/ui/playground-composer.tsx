import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";

/** 底部便签输入区；生成中仍可编辑，Enter 提交、Shift+Enter 换行。 */
export function PlaygroundComposer({
  value,
  generating,
  onChange,
  onSubmit,
}: {
  value: string;
  generating: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <Toolbar
      variant="composer"
      className="playground-composer"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label className="playground-composer-label" htmlFor="image-description">
        当前描述
      </label>
      <textarea
        id="image-description"
        value={value}
        rows={2}
        placeholder="例如：雨后街角的小小花店"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
            return;
          }
          event.preventDefault();
          onSubmit();
        }}
      />
      <Button
        type="submit"
        variant="filled"
        className="playground-submit"
        disabled={generating || !value.trim()}
      >
        {generating ? "正在生成…" : "生成图片"}
      </Button>
    </Toolbar>
  );
}

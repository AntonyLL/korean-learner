import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

type SaveProps = { onSave: (key: string) => void };

function KeyForm({ onSave, editing = false }: SaveProps & { editing?: boolean }) {
  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [invalid, setInvalid] = useState(false);

  return (
    <form className="key-form" onSubmit={(event) => {
      event.preventDefault();
      const trimmed = key.trim();
      if (!trimmed.startsWith("sk-ant-") || /\s/.test(trimmed)) {
        setInvalid(true);
        return;
      }
      onSave(trimmed);
    }}>
      <div className="key-field">
        <input
          type={visible ? "text" : "password"}
          aria-label="Claude 密钥"
          placeholder={editing ? "粘贴新的 Claude 密钥" : "粘贴 Claude 密钥"}
          autoComplete="off" spellCheck={false} autoCapitalize="none"
          aria-invalid={invalid} aria-describedby={invalid ? "key-error" : undefined}
          value={key}
          onChange={(event) => { setKey(event.target.value); setInvalid(false); }}
        />
        <button type="button" aria-label={visible ? "隐藏密钥" : "显示密钥"}
          onClick={() => setVisible(!visible)}>
          <Icon name={visible ? "hidden" : "eye"} size={20} />
        </button>
      </div>
      {invalid && (
        <p id="key-error" role="alert">这看起来不像 Claude 密钥，请检查有没有复制完整或带了多余文字。</p>
      )}
      <button type="submit" className="primary" disabled={!key.trim()}>{editing ? "保存" : "开始使用"}</button>
    </form>
  );
}

export function KeyPage({ onSave }: SaveProps) {
  const { userAgent, maxTouchPoints } = navigator;
  const isIOS = /iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  const showInstallHint = isIOS && !("standalone" in navigator && navigator.standalone === true)
    && !window.matchMedia("(display-mode: standalone)").matches;

  return (
    <main className="key-page">
      <section className="key-card">
        <h1>韩语学习器</h1>
        <p className="secondary">填入你的 Claude 接口密钥就能开始用。密钥只保存在这台设备的浏览器里，只用来连接 Claude。</p>
        {showInstallHint && (
          <p className="install-hint">想当 App 用：先点浏览器的“分享”，选“添加到主屏幕”，从主屏幕打开后再填密钥。</p>
        )}
        <KeyForm onSave={onSave} />
      </section>
    </main>
  );
}

type DialogProps = SaveProps & {
  apiKey: string;
  onClose: () => void;
  onClear: () => void;
};

export function KeyDialog({ apiKey, onSave, onClose, onClear }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="key-sheet">
        <div className="sheet-heading">
          <h2 id="dialog-title">{confirm ? "清除这台设备上的密钥？" : "修改 Claude 密钥"}</h2>
          <button aria-label="关闭" onClick={onClose}><Icon name="close" size={20} /></button>
        </div>
        <div className="key-edit" hidden={confirm}>
          <p className="secondary">当前已保存：sk-ant-••••{apiKey.slice(-4)}</p>
          <KeyForm editing onSave={onSave} />
          <button className="danger clear-key" onClick={() => setConfirm(true)}>清除这台设备上的密钥</button>
        </div>
        {confirm && (
          <>
            <p>清除后需要重新填写密钥才能使用。</p>
            <div className="confirm">
              <button autoFocus onClick={() => setConfirm(false)}>取消</button>
              <button className="danger" onClick={onClear}>确认清除</button>
            </div>
          </>
        )}
      </section>
    </dialog>
  );
}

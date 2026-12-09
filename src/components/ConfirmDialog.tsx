import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export interface ConfirmOptions {
  title: string;
  body?: string;
  /** "삭제되는 것 / 유지되는 것" lists */
  list?: { deletes: string[]; keeps: string[] };
  ok?: string;
  cancel?: string;
  danger?: boolean;
}

type Ask = (o: ConfirmOptions) => Promise<boolean>;
const Ctx = createContext<Ask | null>(null);

/** Promise-based confirm modal (window.confirm cannot show the keep/delete lists). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ o: ConfirmOptions; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback<Ask>((o) => new Promise((resolve) => setState({ o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <Ctx.Provider value={ask}>
      {children}
      {state && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal">
            <h3 id="confirm-title">{state.o.title}</h3>
            {state.o.body && <p>{state.o.body}</p>}
            {state.o.list && (
              <div className="keepdel">
                <div className="del">
                  <b>🗑 삭제되는 것</b>
                  <ul>{state.o.list.deletes.map((d) => <li key={d}>{d}</li>)}</ul>
                </div>
                <div className="keep">
                  <b>✅ 유지되는 것</b>
                  <ul>{state.o.list.keeps.map((d) => <li key={d}>{d}</li>)}</ul>
                </div>
              </div>
            )}
            <div className="row">
              <button className="big" onClick={() => close(false)}>{state.o.cancel ?? '취소'}</button>
              <button className={`big ${state.o.danger === false ? 'primary' : 'danger'}`} onClick={() => close(true)}>{state.o.ok ?? '확인'}</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useConfirm(): Ask {
  const c = useContext(Ctx);
  if (!c) throw new Error('ConfirmProvider missing');
  return c;
}

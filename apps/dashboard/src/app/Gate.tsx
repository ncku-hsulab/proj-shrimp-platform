import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Field } from "@ui";
import { ApiError } from "@/api/client";
import type { Services } from "@/api/queries";
import { WorkspaceState } from "./state";
import { Workspace } from "./Workspace";
import { clearDrafts } from "./draftStore";
import { Startup } from "./Startup";
import { Problem } from "@/components/States";

export function Gate({ services, children }: { services: Services; children: ReactNode }) {
  const { queries, api } = services;
  const session = useQuery(queries.session());
  const board = useQuery({ ...queries.board(), enabled: !!session.data });
  const [key, setKey] = useState("");
  const [failed, setFailed] = useState(false);
  function logout() {
    setKey("");
    setFailed(false);
    clearDrafts();
    services.signOut();
  }
  if (session.error instanceof ApiError && session.error.status === 401) {
    return (
      <main className="center-state sign-in">
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            if (session.isFetching) return;
            api.setToken(key);
            const result = await session.refetch();
            setFailed(!result.isSuccess);
            setKey("");
            if (!result.isSuccess) api.setToken("");
          }}
        >
          <img src="/brand.svg" width="46" height="46" alt="" />
          <h1>登入草蝦場務</h1>
          <p>使用專案提供的存取金鑰。關閉此頁後需重新登入。</p>
          <Field label="存取金鑰" required>
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              required
            />
          </Field>
          {failed && (
            <p className="error" role="alert">
              金鑰無效或已停用
            </p>
          )}
          <Button variant="primary" type="submit" loading={session.isFetching}>
            登入
          </Button>
        </form>
      </main>
    );
  }
  if (session.isError && !session.data)
    return <Problem error={session.error} retry={() => void session.refetch()} />;
  if (session.data && board.error && !board.data)
    return <Problem error={board.error} retry={() => void board.refetch()} />;
  return (
    <Startup session={!!session.data} paused={session.data ? board.isPaused : session.isPaused}>
      {session.data && board.data && (
        <WorkspaceState key={session.data.name} owner={session.data.name}>
          <Workspace services={services} boardQuery={board} user={session.data} logout={logout}>
            {children}
          </Workspace>
        </WorkspaceState>
      )}
    </Startup>
  );
}

import * as vscode from "vscode";
import { Session } from "../sessions/model";
import { openInWorktree, openPr, openSession } from "./open";
import { transcriptPath } from "../sessions/claude";
import { MoreToggle, SessionsView, ViewState } from "../view";

const layouts: { label: string; detail: string; value: ViewState["layout"] }[] = [
  { label: "Compact", detail: "Name · time", value: "compact" },
  { label: "Detailed", detail: "Name · PR · branch · worktree · where it runs · time", value: "detailed" },
  { label: "Branch first", detail: "Branch · name · time", value: "branchFirst" },
];

const ratingAfterOpens = 10;

// Asks once, when a window starts: an open often lands in another window, where a notification here goes unseen.
// Only the focused one, since a restart restores several windows at once. Links to the marketplace this editor installs from: VS Code uses the Marketplace, its forks Open VSX.
export const askForRating = async ({ extension, globalState }: vscode.ExtensionContext) => {
  const due = globalState.get("sessionsOpened", 0) >= ratingAfterOpens && !globalState.get("askedForRating");
  if (!due || !vscode.window.state.focused) return;
  await globalState.update("askedForRating", true);
  const rate = await vscode.window.showInformationMessage(
    "Is Multi-Repo Sessions saving you time? A quick rating helps others find it.",
    "Rate",
  );
  if (!rate) return;
  const url = vscode.env.uriScheme.startsWith("vscode")
    ? `https://marketplace.visualstudio.com/items?itemName=${extension.id}&ssr=false#review-details`
    : `https://open-vsx.org/extension/${extension.id.replace(".", "/")}/reviews`;
  void vscode.env.openExternal(vscode.Uri.parse(url));
};

export const registerCommands = (
  tree: SessionsView,
  refresh: () => Promise<void>,
  context: vscode.ExtensionContext,
): vscode.Disposable[] => {
  const open = async (s: Session, options: Parameters<typeof openSession>[1]) => {
    await openSession(s, options);
    await context.globalState.update("sessionsOpened", context.globalState.get("sessionsOpened", 0) + 1);
  };
  const commands = {
    refresh,
    showLiveOnly: () => tree.setState({ filter: "live" }),
    showAll: () => tree.setState({ filter: "all" }),
    groupByStatus: () => tree.setState({ groupBy: "status" }),
    groupByRepo: () => tree.setState({ groupBy: "repo" }),
    pickLayout: async () => {
      const picked = await vscode.window.showQuickPick(
        layouts.map((l) => ({ ...l, description: l.value === tree.state.layout ? "current" : undefined })),
        { title: "Row layout" },
      );
      if (picked) tree.setState({ layout: picked.value });
    },
    toggleMore: (toggle: MoreToggle) => tree.toggleMore(toggle),
    open: (s: Session) => open(s, {}),
    openInNewWindow: (s: Session) => open(s, { newWindow: true }),
    resumeInEditor: (s: Session) => open(s, { target: "editor" }),
    resumeInTerminal: (s: Session) => open(s, { target: "terminal" }),
    openPr,
    createWorktree: openInWorktree,
    revealTranscript: (s: Session) =>
      vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(transcriptPath(s))),
    copyId: async (s: Session) => {
      await vscode.env.clipboard.writeText(s.id);
      vscode.window.setStatusBarMessage("Copied session ID", 2000);
    },
    // A new GitHub issue with the versions filled in, so it works in any VS Code fork.
    sendFeedback: () => {
      const { version, bugs } = context.extension.packageJSON;
      const body = `\n\n---\nMulti-Repo Sessions ${version} · ${vscode.env.appName} ${vscode.version} · ${process.platform} ${process.arch}`;
      void vscode.env.openExternal(vscode.Uri.parse(`${bugs.url}/new?body=${encodeURIComponent(body)}`));
    },
  };

  return Object.entries(commands).map(([name, run]) =>
    vscode.commands.registerCommand(`multirepoSessions.${name}`, run),
  );
};

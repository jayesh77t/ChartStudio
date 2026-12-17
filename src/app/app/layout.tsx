import { WorkspaceFrame } from "@/components/workspace-frame";

export default function ApplicationLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}


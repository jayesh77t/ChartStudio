import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFoundPage() {
  return <main className="legal-page"><h1>Page not found</h1><p>This page may have moved or the address may be incorrect.</p><Link className="legal-back" href="/app"><ArrowLeft size={13} /> Return to upload</Link></main>;
}

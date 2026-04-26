import { redirect } from 'next/navigation';

export default function LegacyPendingApprovalRedirectPage() {
  redirect('/pending-approval');
}

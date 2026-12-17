'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

function AcceptInvitationInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token');
  const [status, setStatus] = useState<'pending' | 'error'>('pending');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing invitation token');
      return;
    }
    (async () => {
      try {
        const result = await api<{ projectId: string }>('/api/projects/accept-invite', {
          method: 'POST',
          body: { token },
        });
        toast.success('Invitation accepted');
        router.replace(`/projects/${result.projectId}`);
      } catch (err) {
        setStatus('error');
        setMessage((err as Error).message);
      }
    })();
  }, [token, router]);

  return (
    <main className="container flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="sketch-pill mx-auto mb-2 flex h-12 w-12 items-center justify-center bg-[#ffec99] text-[#1e1e1e]">
            {status === 'pending' ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <AlertCircle className="h-5 w-5" />
            )}
          </div>
          <CardTitle className="text-3xl">
            {status === 'pending' ? 'Accepting invitation…' : 'Invitation problem'}
          </CardTitle>
          <CardDescription>
            {status === 'pending' ? 'Hang tight, redirecting to your Taskora. board.' : message}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          {status === 'error' && (
            <Button variant="outline" asChild>
              <Link href="/dashboard">Go to dashboard</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense
      fallback={
        <div className="container flex min-h-[60vh] items-center justify-center">
          <Skeleton className="sketch-card h-44 w-full max-w-md" />
        </div>
      }
    >
      <AcceptInvitationInner />
    </Suspense>
  );
}

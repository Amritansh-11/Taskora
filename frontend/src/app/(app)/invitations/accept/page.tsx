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
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-md rounded-lg border bg-card shadow-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-md border bg-muted text-foreground">
            {status === 'pending' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <AlertCircle className="h-4 w-4 text-destructive" />
            )}
          </div>
          <CardTitle className="font-serif text-2xl font-normal tracking-tight">
            {status === 'pending' ? 'Accepting invitation…' : 'Invitation problem'}
          </CardTitle>
          <CardDescription>
            {status === 'pending' ? 'Hang tight, redirecting to the Taskora project.' : message}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          {status === 'error' && (
            <Button variant="outline" asChild className="rounded-md font-mono text-xs">
              <Link href="/dashboard">Go to dashboard</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Skeleton className="h-44 w-full max-w-md rounded-lg" />
        </div>
      }
    >
      <AcceptInvitationInner />
    </Suspense>
  );
}

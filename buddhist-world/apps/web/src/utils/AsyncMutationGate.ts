/**
 * Prevents overlapping user mutations that share one UI refresh/fencing lifecycle.
 * The server remains authoritative; this only serializes client-side actions.
 */
export class AsyncMutationGate {
  private nextLease = 0;
  private acquiredLease: number | null = null;

  tryAcquire(): boolean {
    return this.tryAcquireLease() !== null;
  }

  tryAcquireLease(): number | null {
    if (this.acquiredLease !== null) return null;
    const lease = ++this.nextLease;
    this.acquiredLease = lease;
    return lease;
  }

  release(lease?: number): void {
    // A stale operation may release only the lease it originally acquired.
    if (lease === undefined || this.acquiredLease === lease) this.acquiredLease = null;
  }
}

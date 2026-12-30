import { Toaster } from 'sonner';

/** Short messages at the bottom left. The lift, in pixels, keeps them above whatever else sits in that corner. */
export function Toasts({ lift }: { lift: number }) {
  return (
    <Toaster
      position="bottom-left"
      offset={{ bottom: 24 + lift }}
      mobileOffset={{ bottom: 16 + lift }}
      toastOptions={{ classNames: { toast: '!rounded-lg !border-line !bg-navy !text-white !shadow-pop !font-sans !text-sm', description: '!text-navy-text', error: '!bg-red', actionButton: '!bg-white !text-navy' } }}
    />
  );
}

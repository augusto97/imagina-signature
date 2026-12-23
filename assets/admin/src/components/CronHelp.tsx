import { useState, type FC } from 'react';
import { Copy, Check } from 'lucide-react';
import { Button } from './Button';
import { copyText } from '@admin/pages/settings/microsoft365/browser';
import { __ } from '@admin/i18n';

/** `Cron::system_commands()`: only sent to people who can manage the server. */
export interface CronCommands {
  schedule: string;
  url: string;
  php: string;
}

const Command: FC<{ label: string; command: string }> = ({ label, command }) => {
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    if (await copyText(command)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div>
      <p className="mb-1 text-[12px] font-medium">{label}</p>
      <div className="flex flex-col items-start gap-2 sm:flex-row">
        <code className="w-full min-w-0 flex-1 break-all rounded-md border border-[var(--border-default)] bg-white px-2.5 py-2 font-mono text-[12px] text-[var(--text-primary)]">
          {command}
        </code>
        <Button
          size="sm"
          onClick={() => void copy()}
          icon={copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
        >
          <span role="status">{copied ? __('Copied') : __('Copy command')}</span>
        </Button>
      </div>
    </div>
  );
};

/** How to replace WP-Cron from the hosting panel, with this site's own commands. */
export const CronHelp: FC<{ commands: CronCommands }> = ({ commands }) => (
  <div className="space-y-3 text-[12.5px]">
    <ol className="list-decimal space-y-1 ps-5">
      <li>{__('Open your hosting panel and look for “Cron jobs” (or “Scheduled tasks”).')}</li>
      <li>{__('Add a task that runs every 5 minutes with this command.')}</li>
      <li>{__('That’s all: this notice disappears by itself in a few minutes.')}</li>
    </ol>
    <Command label={__('Command')} command={commands.url} />
    <details>
      <summary className="is-touch cursor-pointer py-0.5 text-[12px] font-medium underline-offset-2 hover:underline">
        {__('If your hosting asks for something else')}
      </summary>
      <div className="mt-2 space-y-3">
        <Command label={__('Command with PHP')} command={commands.php} />
        <Command
          label={__('Complete line for a crontab file')}
          command={`${commands.schedule} ${commands.url}`}
        />
      </div>
    </details>
  </div>
);

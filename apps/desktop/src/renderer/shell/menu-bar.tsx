import type { CommandContribution, MenuName } from '@livebench/module';
import { Kbd } from '@livebench/ui';
import { Menubar } from 'radix-ui';
import { Fragment } from 'react';
import { useApp } from './shell.tsx';

const MENUS: MenuName[] = ['File', 'Edit', 'View', 'Simulation', 'Help'];

export function MenuBar() {
  const app = useApp();
  return (
    <Menubar.Root className="menu-bar">
      {MENUS.map((name) => (
        <Menubar.Menu key={name}>
          <Menubar.Trigger className="menu-trigger">{name}</Menubar.Trigger>
          <Menubar.Portal>
            <Menubar.Content className="menu" align="start" sideOffset={4} collisionPadding={8}>
              {app.commands.menu(name).map((group, index) => (
                <Fragment key={group[0]?.id}>
                  {index > 0 && <Menubar.Separator className="menu-separator" />}
                  {group.map((command) => (
                    <MenuItem key={command.id} command={command} />
                  ))}
                </Fragment>
              ))}
            </Menubar.Content>
          </Menubar.Portal>
        </Menubar.Menu>
      ))}
    </Menubar.Root>
  );
}

function MenuItem({ command }: { command: CommandContribution }) {
  const { commands } = useApp();
  const Icon = command.icon;
  const shortcut = commands.shortcut(command);
  return (
    <Menubar.Item
      className="menu-item"
      disabled={!commands.isEnabled(command)}
      onSelect={() => commands.run(command.id)}
    >
      <span className="menu-icon">{Icon && <Icon />}</span>
      {command.title}
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </Menubar.Item>
  );
}

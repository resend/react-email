import { PluginKey } from '@tiptap/pm/state';
import { useCurrentEditor, useEditorState } from '@tiptap/react';
import { BubbleMenu, type BubbleMenuProps } from '@tiptap/react/menus';
import * as React from 'react';
import { EditorFocusScope } from '../editor-focus-scope';
import { BubbleMenuAlignCenter } from './align-center';
import { BubbleMenuAlignLeft } from './align-left';
import { BubbleMenuAlignRight } from './align-right';
import { BubbleMenuBold } from './bold';
import { BubbleMenuCode } from './code';
import { BubbleMenuContext } from './context';
import { BubbleMenuItemGroup } from './group';
import { BubbleMenuItalic } from './italic';
import { BubbleMenuLinkSelector } from './link-selector';
import { BubbleMenuNodeSelector } from './node-selector';
import { BubbleMenuStrike } from './strike';
import { bubbleMenuTriggers, type TriggerFn } from './triggers';
import { BubbleMenuUnderline } from './underline';
import { BubbleMenuUppercase } from './uppercase';

const defaultPluginKey = new PluginKey('bubbleMenu');

export interface BubbleMenuRootProps
  extends React.ComponentPropsWithoutRef<'div'> {
  trigger?: TriggerFn;
  pluginKey?: PluginKey;
  hideWhenActiveNodes?: string[];
  hideWhenActiveMarks?: string[];
  placement?: 'top' | 'bottom';
  offset?: number;
  onHide?: () => void;
  appendTo?: BubbleMenuProps['appendTo'];
  options?: BubbleMenuProps['options'];
}

function Root({
  trigger,
  pluginKey = defaultPluginKey,
  hideWhenActiveNodes = [],
  hideWhenActiveMarks = [],
  placement = 'bottom',
  offset = 8,
  onHide,
  appendTo,
  options,
  className,
  children,
  ...rest
}: BubbleMenuRootProps) {
  const { editor } = useCurrentEditor();
  const [isEditing, setIsEditing] = React.useState(false);

  const resolvedTrigger =
    trigger ??
    bubbleMenuTriggers.textSelection(hideWhenActiveNodes, hideWhenActiveMarks);

  if (!editor) {
    return null;
  }

  return (
    <EditorFocusScope>
      <BubbleMenu
        editor={editor}
        pluginKey={pluginKey}
        shouldShow={resolvedTrigger}
        appendTo={appendTo}
        options={{
          placement,
          offset,
          ...options,
          onHide: () => {
            setIsEditing(false);
            options?.onHide?.();
            onHide?.();
          },
        }}
      >
        <BubbleMenuContext.Provider value={{ editor, isEditing, setIsEditing }}>
          {/* React sets these props, because Turbopack before Next.js 16.5 drops TipTap's attribute and style sync. */}
          <div data-re-bubble-menu="" className={className} {...rest}>
            {children}
          </div>
        </BubbleMenuContext.Provider>
      </BubbleMenu>
    </EditorFocusScope>
  );
}

const textPluginKey = new PluginKey('textBubbleMenu');

interface BubbleMenuDefaultProps
  extends Omit<React.ComponentPropsWithoutRef<'div'>, 'children'> {
  hideWhenActiveNodes?: string[];
  hideWhenActiveMarks?: string[];
  placement?: 'top' | 'bottom';
  offset?: number;
  onHide?: () => void;
}

function Default({
  hideWhenActiveNodes,
  hideWhenActiveMarks,
  placement,
  offset,
  onHide,
  className,
  ...rest
}: BubbleMenuDefaultProps) {
  const [isNodeSelectorOpen, setIsNodeSelectorOpen] = React.useState(false);
  const [isLinkSelectorOpen, setIsLinkSelectorOpen] = React.useState(false);
  const { editor } = useCurrentEditor();

  const isCodeActive = useEditorState({
    editor,
    selector: ({ editor: e }) => e?.isActive('code') ?? false,
  });

  const handleNodeSelectorOpenChange = React.useCallback((open: boolean) => {
    setIsNodeSelectorOpen(open);
    if (open) {
      setIsLinkSelectorOpen(false);
    }
  }, []);

  const handleLinkSelectorOpenChange = React.useCallback((open: boolean) => {
    setIsLinkSelectorOpen(open);
    if (open) {
      setIsNodeSelectorOpen(false);
    }
  }, []);

  const handleHide = React.useCallback(() => {
    setIsNodeSelectorOpen(false);
    setIsLinkSelectorOpen(false);
    onHide?.();
  }, [onHide]);

  return (
    <Root
      pluginKey={textPluginKey}
      hideWhenActiveNodes={hideWhenActiveNodes}
      hideWhenActiveMarks={hideWhenActiveMarks}
      placement={placement}
      offset={offset}
      onHide={handleHide}
      className={className}
      {...rest}
    >
      {isCodeActive ? (
        <>
          <BubbleMenuNodeSelector
            open={isNodeSelectorOpen}
            onOpenChange={handleNodeSelectorOpenChange}
          />
          <BubbleMenuCode />
        </>
      ) : (
        <>
          <BubbleMenuNodeSelector
            open={isNodeSelectorOpen}
            onOpenChange={handleNodeSelectorOpenChange}
          />
          <BubbleMenuLinkSelector
            open={isLinkSelectorOpen}
            onOpenChange={handleLinkSelectorOpenChange}
          />
          <BubbleMenuItemGroup>
            <BubbleMenuBold />
            <BubbleMenuItalic />
            <BubbleMenuUnderline />
            <BubbleMenuStrike />
            <BubbleMenuCode />
            <BubbleMenuUppercase />
          </BubbleMenuItemGroup>
          <BubbleMenuItemGroup>
            <BubbleMenuAlignLeft />
            <BubbleMenuAlignCenter />
            <BubbleMenuAlignRight />
          </BubbleMenuItemGroup>
        </>
      )}
    </Root>
  );
}

function RootWithDefault({ children, ...rest }: BubbleMenuRootProps) {
  if (children) {
    return <Root {...rest}>{children}</Root>;
  }

  return <Default {...rest} />;
}

export { RootWithDefault as BubbleMenuRoot };

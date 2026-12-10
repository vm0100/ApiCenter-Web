import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { CheckIcon, CopyIcon } from "lucide-react"

import { Button } from "@/app/shared/components/ui/button"
import { cn } from "@/app/shared/lib/utils"

const codeBlockVariants = cva(
  "group/code-block relative flex w-full min-w-0 flex-col overflow-hidden rounded-lg bg-card text-sm has-[>[data-slot=code-block-content]:focus-visible]:ring-2 has-[>[data-slot=code-block-content]:focus-visible]:ring-ring/30 data-[size=sm]:text-xs",
  {
    variants: {
      variant: {
        default:
          "border border-border text-foreground has-[>[data-slot=code-block-content]:focus-visible]:border-ring",
        success:
          "border border-emerald-200/90 text-foreground has-[>[data-slot=code-block-content]:focus-visible]:border-emerald-400",
        destructive:
          "border border-destructive/30 text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function CodeBlock({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof codeBlockVariants> & { size?: "default" | "sm" }) {
  return (
    <div
      data-slot="code-block"
      data-variant={variant}
      data-size={size}
      className={cn(codeBlockVariants({ variant }), className)}
      {...props}
    />
  )
}

function CodeBlockHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-header"
      className={cn(
        "flex h-8 min-w-0 shrink-0 items-center gap-2 border-b border-border bg-muted/40 px-3 text-[11px] text-muted-foreground group-data-[variant=success]/code-block:border-emerald-200/80 group-data-[variant=success]/code-block:bg-emerald-50/70 group-data-[variant=success]/code-block:text-emerald-800 group-data-[variant=destructive]/code-block:border-destructive/20 group-data-[variant=destructive]/code-block:bg-destructive/10 group-data-[variant=destructive]/code-block:text-destructive *:has-[>[data-slot=code-block-title]]:min-w-0",
        className
      )}
      {...props}
    />
  )
}

function CodeBlockTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-title"
      className={cn(
        "flex min-w-0 items-center gap-2 truncate font-mono text-[11px] font-medium text-foreground group-data-[variant=success]/code-block:text-emerald-800 group-data-[variant=destructive]/code-block:text-destructive [&_svg]:pointer-events-none [&_svg]:inline-block [&_svg]:align-middle [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    />
  )
}

function CodeBlockActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-actions"
      className={cn(
        "ms-auto flex shrink-0 items-center gap-1.5 [[data-slot=code-block]>&]:absolute [[data-slot=code-block]>&]:end-2 [[data-slot=code-block]>&]:top-2 [[data-slot=code-block]>&]:z-10 [[data-slot=code-block]>&]:opacity-0 [[data-slot=code-block]>&]:transition-opacity [[data-slot=code-block]>&]:group-focus-within/code-block:opacity-100 [[data-slot=code-block]>&]:group-hover/code-block:opacity-100 [[data-slot=code-block]>&]:*:[button]:bg-background [[data-slot=code-block]>&]:*:[button]:ring-1 [[data-slot=code-block]>&]:*:[button]:ring-foreground/10",
        className
      )}
      {...props}
    />
  )
}

function CodeBlockCopyButton({
  value,
  variant = "ghost",
  size = "xs",
  label,
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button> & { value: string; label?: boolean }) {
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!copied) {
      return
    }

    const timeout = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timeout)
  }, [copied])

  return (
    <>
      <Button
        type="button"
        data-slot="code-block-copy-button"
        data-copied={copied || undefined}
        variant={variant}
        size={label ? size : "icon-xs"}
        aria-label={copied ? "已复制" : "复制代码"}
        title={copied ? "已复制" : "复制代码"}
        className={cn(
          label && "h-5 gap-1 px-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground",
          className
        )}
        onClick={(event) => {
          onClick?.(event)
          navigator.clipboard
            .writeText(value)
            .then(() => setCopied(true))
            .catch(() => {})
        }}
        {...props}
      >
        {copied ? (
          <CheckIcon className="h-3 w-3 text-emerald-600" />
        ) : (
          <CopyIcon className="h-3 w-3" />
        )}
        {label && <span>{copied ? "已复制" : "复制"}</span>}
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? "已复制" : ""}
      </span>
    </>
  )
}

function CodeBlockContent({
  className,
  children,
  style,
  wrap = false,
  lineNumbers = false,
  startLine = 1,
  ...props
}: React.ComponentProps<"pre"> & {
  wrap?: boolean
  lineNumbers?: boolean
  startLine?: number
}) {
  return (
    <pre
      data-slot="code-block-content"
      data-wrap={wrap ? "true" : undefined}
      data-numbered={lineNumbers ? "true" : undefined}
      dir="ltr"
      tabIndex={0}
      style={{ counterReset: `line ${startLine - 1}`, ...style }}
      className={cn(
        "group/code-content m-0 min-h-0 min-w-0 overflow-auto bg-[#ffffff] px-3 py-2.5 text-start font-mono text-xs leading-5 text-[#000000] outline-none data-[numbered=true]:px-0 data-[wrap=true]:break-words data-[wrap=true]:whitespace-pre-wrap",
        lineNumbers && "apicenter-codeblock-numbered",
        className
      )}
      {...props}
    >
      <code
        data-slot="code-block-code"
        className="grid min-h-5 min-w-max content-start group-data-[numbered=true]/code-content:grid-cols-[27px_1fr] group-data-[wrap=true]/code-content:min-w-0"
      >
        {lineNumbers && typeof children === "string"
          ? children
              .replace(/\n$/, "")
              .split("\n")
              .map((line, index) => (
                <CodeBlockLine key={index}>{line}</CodeBlockLine>
              ))
          : children}
      </code>
    </pre>
  )
}

const codeBlockLineVariants = cva(
  "relative -mx-3 block min-h-5 px-3 before:w-[27px] before:pr-2 before:text-end before:text-xs before:leading-5 before:text-[#237893] before:tabular-nums after:absolute after:start-1 after:top-0 after:text-muted-foreground after:select-none group-data-[numbered=true]/code-content:mx-0 group-data-[numbered=true]/code-content:px-0 group-data-[numbered=true]/code-content:col-span-2 group-data-[numbered=true]/code-content:grid group-data-[numbered=true]/code-content:grid-cols-subgrid group-data-[numbered=true]/code-content:[counter-increment:line] group-data-[numbered=true]/code-content:before:content-[counter(line)] group-data-[numbered=true]/code-content:before:select-none",
  {
    variants: {
      variant: {
        default: "",
        added: "bg-emerald-500/10 after:text-emerald-600 after:content-['+']",
        removed: "bg-destructive/10 after:text-destructive after:content-['−']",
        highlighted: "bg-primary/5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function CodeBlockLine({
  className,
  variant = "default",
  children,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof codeBlockLineVariants>) {
  const empty =
    children === undefined ||
    children === null ||
    children === "" ||
    (Array.isArray(children) && children.length === 0)

  return (
    <span
      data-slot="code-block-line"
      data-variant={variant}
      className={cn(codeBlockLineVariants({ variant }), className)}
      {...props}
    >
      <span
        data-slot="code-block-line-content"
        className="min-w-0 group-data-[numbered=true]/code-content:pl-2 group-data-[numbered=true]/code-content:pr-3"
      >
        {empty ? "\n" : children}
      </span>
    </span>
  )
}

function CodeBlockFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-footer"
      className={cn(
        "flex min-w-0 shrink-0 items-center gap-2 border-t border-border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  CodeBlock,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockContent,
  CodeBlockLine,
  CodeBlockFooter,
}

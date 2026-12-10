import type { Button } from '@/app/shared/components/ui/button';
import type { Checkbox } from '@/app/shared/components/ui/checkbox';
import type {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import type { Input } from '@/app/shared/components/ui/input';
import type { Label } from '@/app/shared/components/ui/label';
import type { SelectField } from '@/app/shared/components/ui/select-field';
import type { Switch } from '@/app/shared/components/ui/switch';
import type { Textarea } from '@/app/shared/components/ui/textarea';
import type {
  LightCodeBlock,
  LightCodeEditor,
} from '@/app/shared/components/editor/LightCodeEditor';

export interface AppSharedComponentRegistry {
  Button: typeof Button;
  Checkbox: typeof Checkbox;
  Dialog: typeof Dialog;
  DialogContent: typeof DialogContent;
  DialogDescription: typeof DialogDescription;
  DialogFooter: typeof DialogFooter;
  DialogHeader: typeof DialogHeader;
  DialogTitle: typeof DialogTitle;
  Input: typeof Input;
  Label: typeof Label;
  SelectField: typeof SelectField;
  Switch: typeof Switch;
  Textarea: typeof Textarea;
  LightCodeEditor: typeof LightCodeEditor;
  LightCodeBlock: typeof LightCodeBlock;
}

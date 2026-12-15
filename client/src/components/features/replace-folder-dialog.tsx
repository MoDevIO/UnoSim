import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface ReplacePrompt {
  readonly folder: string;
  readonly names: readonly string[];
}

interface ReplaceFolderDialogProps {
  readonly prompt: ReplacePrompt | undefined;
  readonly onAnswer: (replace: boolean) => void;
}

/** Asks before "Save All Files" replaces files that already sit in the sketch folder. */
export function ReplaceFolderDialog({ prompt, onAnswer }: ReplaceFolderDialogProps) {
  return (
    <AlertDialog open={prompt !== undefined} onOpenChange={(open) => !open && onAnswer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace files in "{prompt?.folder}"?</AlertDialogTitle>
          <AlertDialogDescription>
            The folder already contains {prompt?.names.join(", ")}. Saving replaces them. Other files in the folder are kept.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onAnswer(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => onAnswer(true)}>Replace</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

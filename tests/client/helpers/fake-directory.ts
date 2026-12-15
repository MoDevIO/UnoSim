import type { DirectoryLike, FileLike } from "@/lib/save-sketch-folder";

type FileNode = { kind: "file"; content: string };
type DirNode = { kind: "dir"; children: Map<string, FileNode | DirNode> };

const domError = (name: string) => new DOMException("", name);

class FakeDirectory implements DirectoryLike {
  constructor(
    readonly name: string,
    readonly node: DirNode,
    private readonly failOnWrite: () => boolean,
  ) {}

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryLike> {
    let child = this.node.children.get(name);
    if (!child && options?.create) {
      child = { kind: "dir", children: new Map() };
      this.node.children.set(name, child);
    }
    if (!child) throw domError("NotFoundError");
    if (child.kind !== "dir") throw domError("TypeMismatchError");
    return new FakeDirectory(name, child, this.failOnWrite);
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike> {
    let child = this.node.children.get(name);
    if (!child && options?.create) {
      child = { kind: "file", content: "" };
      this.node.children.set(name, child);
    }
    if (!child) throw domError("NotFoundError");
    if (child.kind !== "file") throw domError("TypeMismatchError");
    const file = child;
    const failOnWrite = this.failOnWrite;
    return {
      async createWritable() {
        let pending = "";
        return {
          async write(data: string) {
            if (failOnWrite()) throw new Error("disk full");
            pending = data;
          },
          async close() {
            file.content = pending;
          },
        };
      },
    };
  }

  async isSameEntry(other: DirectoryLike): Promise<boolean> {
    return other instanceof FakeDirectory && other.node === this.node;
  }
}

/** An in-memory folder tree standing in for a directory handle of the File System Access API. */
export function fakeDirectory(name: string, files: Record<string, string> = {}) {
  let failing = false;
  const root: DirNode = { kind: "dir", children: new Map() };
  const add = (node: DirNode, path: string, content: string) => {
    const [head, ...rest] = path.split("/");
    if (rest.length === 0) {
      node.children.set(head!, { kind: "file", content });
      return;
    }
    let child = node.children.get(head!);
    if (!child) {
      child = { kind: "dir", children: new Map() };
      node.children.set(head!, child);
    }
    add(child as DirNode, rest.join("/"), content);
  };
  for (const [path, content] of Object.entries(files)) add(root, path, content);

  const flatten = (node: DirNode, prefix: string, out: Record<string, string>) => {
    for (const [childName, child] of node.children) {
      if (child.kind === "file") out[`${prefix}${childName}`] = child.content;
      else flatten(child, `${prefix}${childName}/`, out);
    }
    return out;
  };

  return {
    handle: new FakeDirectory(name, root, () => failing),
    /** All files below the folder: path (relative to it) -> content. */
    snapshot: () => flatten(root, "", {}),
    failWrites: () => {
      failing = true;
    },
  };
}

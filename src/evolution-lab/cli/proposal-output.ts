import { isAbsolute, relative, resolve, sep } from "node:path";

/** Prevent legacy proposal commands from replacing installed or active skill files. */
export function assertProposalOutputDirectory(input: {
  outputPath: string;
  cwd: string;
  storageRoot: string;
}): string {
  const outputPath = resolve(input.cwd, input.outputPath);
  const protectedRoots = [
    resolve(input.storageRoot, "substrate"),
    resolve(input.cwd, ".agents", "skills"),
  ];
  for (const protectedRoot of protectedRoots) {
    const fromProtectedRoot = relative(protectedRoot, outputPath);
    if (
      fromProtectedRoot === "" ||
      (fromProtectedRoot !== ".." && !fromProtectedRoot.startsWith(`..${sep}`) && !isAbsolute(fromProtectedRoot))
    ) {
      throw new Error(`Legacy proposal output cannot write to active path '${outputPath}'; use compose seal/activate for publication.`);
    }
  }
  return outputPath;
}

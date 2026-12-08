export function Icon({ svg, label }: { svg: string; label?: string }) {
  return <span aria-hidden={!label} dangerouslySetInnerHTML={{ __html: svg }} />;
}

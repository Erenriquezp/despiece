/** Mark the section in the middle of the screen: on a wide one, its picture is the one that shows. */
export function followSections(sections) {
  const observer = new IntersectionObserver(
    entries => {
      for (const { isIntersecting, target } of entries)
        if (isIntersecting) for (const section of sections) section.classList.toggle('current', section === target);
    },
    { rootMargin: '-50% 0px' },
  );
  for (const section of sections) observer.observe(section);
}

import type { Ref } from 'react';
import type { QuestionTextPart } from '../types';

interface QuestionTextProps {
  parts: QuestionTextPart[];
  ref?: Ref<HTMLHeadingElement>;
}

export function QuestionText({ parts, ref }: QuestionTextProps) {
  return (
    <h2 ref={ref} tabIndex={-1} className="rounded-control text-balance">
      {parts.map((part, index) => {
        if (part.type === 'text') {
          return <span key={index}>{part.content}</span>;
        } else {
          return (
            <span key={index} className="font-bold text-teal">
              {part.cityName}, {part.countryName}
            </span>
          );
        }
      })}
    </h2>
  );
}

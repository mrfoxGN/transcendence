import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class RenameWorkspaceFileDto {
  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  // The filename validator intentionally checks the ASCII control-character range.
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\x00-\x1f\x7f/\\]+$/, {
    message: 'Enter a filename without slashes or control characters.',
  })
  displayName!: string;
}

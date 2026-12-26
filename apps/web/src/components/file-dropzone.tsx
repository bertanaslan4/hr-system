'use client';

import Dropzone from 'dropzone';
import 'dropzone/dist/dropzone.css';
import { useEffect, useRef } from 'react';

type FileDropzoneProps = {
  // MIME türleri, ör. ['application/pdf', 'image/png']
  accept: string[];
  maxMb: number;
  // Seçilen dosya; kaldırılırsa undefined.
  onFile: (file: File | undefined) => void;
  message: string;
};

// Dropzone.js ile sürükle-bırak dosya seçici. Dosya sunucuya otomatik gönderilmez;
// çağıran taraf onFile ile dosyayı alır ve kendi isteğini yapar.
export function FileDropzone({ accept, maxMb, onFile, message }: FileDropzoneProps) {
  const ref = useRef<HTMLDivElement>(null);
  const onFileRef = useRef(onFile);

  useEffect(() => {
    onFileRef.current = onFile;
  }, [onFile]);

  const acceptKey = accept.join(',');

  useEffect(() => {
    if (!ref.current) return;
    const dz = new Dropzone(ref.current, {
      url: '#',
      autoProcessQueue: false,
      maxFiles: 1,
      maxFilesize: maxMb,
      acceptedFiles: acceptKey,
      addRemoveLinks: true,
      dictDefaultMessage: message,
      dictInvalidFileType: 'Bu dosya türü desteklenmiyor.',
      dictFileTooBig: `Dosya en fazla ${maxMb} MB olabilir.`,
      dictRemoveFile: 'Kaldır',
      dictMaxFilesExceeded: 'Yalnızca bir dosya seçebilirsiniz.',
    });
    dz.on('addedfile', (file) => onFileRef.current(file as unknown as File));
    dz.on('removedfile', () => onFileRef.current(undefined));
    // Tek dosya sınırında yeni dosya eskisinin yerine geçer.
    dz.on('maxfilesexceeded', (file) => {
      dz.removeAllFiles(true);
      dz.addFile(file);
    });
    return () => {
      dz.destroy();
    };
  }, [acceptKey, maxMb, message]);

  return <div ref={ref} className="dropzone rounded-3" />;
}

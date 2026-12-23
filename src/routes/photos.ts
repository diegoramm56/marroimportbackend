import { Router } from 'express'
import { z } from 'zod'
import { S3Client, PutObjectCommand, GetObjectCommand, CopyObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { fileTypeFromBuffer } from 'file-type'
import { prisma } from '../database/prisma.js'

const Bucket = process.env.R2_BUCKET ?? 'marro-import'
let storage: S3Client | undefined
function client() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) throw new Error('Falta configurar R2')
  return storage ??= new S3Client({ region: 'auto', endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' })
}
export async function photoUrl(value: string, expiresIn = 14400) {
  if (!value.startsWith('r2:')) return value
  return getSignedUrl(client(), new GetObjectCommand({ Bucket, Key: value.slice(3) }), { expiresIn })
}
export const photosRouter = Router()
const input = z.object({
  id: z.string().uuid(),
  confirmar: z.boolean().optional(),
  tipo: z.enum(['compra', 'resultado_final', 'venta']).default('compra'),
})
photosRouter.post(['/motocicletas/:moto/fotos','/motocicletas/:moto/reparaciones/:repair/fotos'], async (req,res,next) => {
  const { moto, repair } = req.params as { moto: string; repair?: string }
  const data = input.safeParse(req.body)
  if (!data.success || !z.string().uuid().safeParse(moto).success ||
      (repair && (!z.string().uuid().safeParse(repair).success || data.data.tipo !== 'compra'))) {
    res.status(400).json({ message: 'Identificador de foto inválido' }); return
  }
  const { id, tipo } = data.data
  const Key = repair ? `motos/${moto}/reparaciones/${repair}/${id}` : `motos/${moto}/${tipo}/${id}`
  const staging = 'pendientes/' + Key
  try {
    const parent = repair ? await prisma.reparaciones.findFirst({ where: { id: repair, motocicleta_id: moto }, select: { id:true } })
      : await prisma.motocicletas.findUnique({ where: { id:moto }, select: { id:true } })
    if (!parent) { res.status(404).json({ message:'Registro no encontrado' }); return }
    const exists = repair ? await prisma.reparacion_fotos.findUnique({ where:{object_key:Key} })
      : await prisma.fotografias.findUnique({ where:{object_key:Key} })
    if (exists) { res.json({ guardada:true }); return }
    if (!data.data.confirmar) {
      res.json({ uploadUrl: await getSignedUrl(client(), new PutObjectCommand({Bucket,Key:staging}), {expiresIn:900}) }); return
    }
    const head = await client().send(new GetObjectCommand({Bucket,Key:staging,Range:'bytes=0-65535'}))
    const bytes = await head.Body?.transformToByteArray()
    const format = bytes?.length ? await fileTypeFromBuffer(bytes) : undefined
    if (!format?.mime.startsWith('image/')) {
      await client().send(new DeleteObjectCommand({Bucket,Key:staging}))
      res.status(415).json({message:'El contenido no se reconoce como una fotografía'}); return
    }
    await client().send(new CopyObjectCommand({Bucket,Key,CopySource:Bucket+'/'+staging, CopySourceIfMatch:head.ETag!,
      MetadataDirective:'REPLACE',ContentType:format.mime}))
    await prisma.$transaction(async tx => {
      if (repair) {
        await tx.$queryRaw`SELECT id FROM reparaciones WHERE id = ${repair}::uuid FOR UPDATE`
        if (await tx.reparacion_fotos.findUnique({where:{object_key:Key}})) return
        if (await tx.reparacion_fotos.count({where:{reparacion_id:repair}})>=10) throw new Error('photo_limit')
        await tx.reparacion_fotos.create({data:{id,reparacion_id:repair,object_key:Key}})
      } else {
        await tx.$queryRaw`SELECT id FROM motocicletas WHERE id = ${moto}::uuid FOR UPDATE`
        if (await tx.fotografias.findUnique({where:{object_key:Key}})) return
        const orden = await tx.fotografias.count({where:{motocicleta_id:moto,tipo}})
        if (orden>=10) throw new Error('photo_limit')
        await tx.fotografias.create({data:{id,motocicleta_id:moto,object_key:Key,url:'r2:'+Key,tipo,orden,usuario_id:res.locals.session.sub}})
      }
    })
    await client().send(new DeleteObjectCommand({Bucket,Key:staging}))
    res.status(201).json({guardada:true})
  } catch(e) {
    if (e instanceof Error && e.message==='photo_limit') {
      await Promise.allSettled([Key,staging].map(key=>client().send(new DeleteObjectCommand({Bucket,Key:key}))))
      res.status(409).json({message:'Solo se permiten 10 fotos por registro'}); return
    }
    next(e)
  }
})

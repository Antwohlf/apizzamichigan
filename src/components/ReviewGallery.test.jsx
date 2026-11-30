import { fireEvent, render, screen } from '@testing-library/react'
import ReviewGallery from './ReviewGallery'

const photos = [
  { id: 'pizza-17-a', publicUrl: 'https://example.com/pizza/17/first.webp' },
  { id: 'pizza-17-b', publicUrl: 'https://example.com/pizza/17/second.webp' },
]

afterEach(() => jest.restoreAllMocks())

test('keeps a loaded photo visible when map data refreshes the photo objects', () => {
  const { rerender } = render(<ReviewGallery photos={photos} placeName="Mootz" />)
  fireEvent.click(screen.getByRole('button', { name: /Open photo 1 for Mootz/ }))
  const image = screen.getByRole('img', { name: 'Mootz detail 1 of 2' })
  fireEvent.load(image)
  expect(image).toHaveClass('review-lightbox__image--loaded')

  rerender(<ReviewGallery photos={photos.map(photo => ({ ...photo }))} placeName="Mootz" />)
  expect(screen.queryByText('Loading photo…')).not.toBeInTheDocument()
  expect(image).toHaveClass('review-lightbox__image--loaded')
})

test('shows an already cached photo without waiting for another load event', () => {
  jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
  jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1920)
  render(<ReviewGallery photos={photos} placeName="Mootz" />)
  fireEvent.click(screen.getByRole('button', { name: /Open photo 1 for Mootz/ }))
  expect(screen.getByRole('img', { name: 'Mootz detail 1 of 2' })).toHaveClass('review-lightbox__image--loaded')
  expect(screen.queryByText('Loading photo…')).not.toBeInTheDocument()
})

test('resets loading for a different photo and still reports failures', () => {
  render(<ReviewGallery photos={photos} placeName="Mootz" />)
  fireEvent.click(screen.getByRole('button', { name: /Open photo 1 for Mootz/ }))
  fireEvent.load(screen.getByRole('img', { name: 'Mootz detail 1 of 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
  expect(screen.getByText('Loading photo…')).toBeInTheDocument()
  fireEvent.error(screen.getByRole('img', { name: 'Mootz detail 2 of 2' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Photo failed to load')
})

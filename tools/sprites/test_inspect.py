"""幾何の試験。DINOv2・GPU・通信は使わない。"""
import unittest
import numpy as np
from PIL import Image, ImageDraw
from image_inspect import geometry, dhash, subject_geometry


class ImageGeometryTest(unittest.TestCase):
    def test_empty_background_is_not_a_person(self):
        with self.assertRaises(ValueError):
            geometry(Image.new('RGB',(100,100),'#ff00ff'), np.array([255,0,255]))

    def test_foreground_and_clutter(self):
        image=Image.new('RGB',(100,100),'#ff00ff')
        ImageDraw.Draw(image).rectangle((20,10,79,89), fill='navy')
        bbox,border,ratio=geometry(image,np.array([255,0,255]))
        np.testing.assert_allclose(bbox,[.2,.1,.8,.9])
        self.assertEqual(border,1)
        self.assertAlmostEqual(ratio,.48)
        ImageDraw.Draw(image).rectangle((0,0,99,2),fill='black')
        self.assertLess(geometry(image,np.array([255,0,255]))[1],1)
        self.assertEqual(len(dhash(image)),16)


    def test_shifted_magenta_still_measures_the_person(self):
        # Actual FLUX output corners were around (200, 50, 168), rather than
        # exactly the requested (255, 0, 255). This used to mark the whole image.
        image=Image.new('RGB',(100,100),(200,50,168))
        ImageDraw.Draw(image).rectangle((20,10,79,89), fill='navy')
        bbox,border,ratio=geometry(image,np.array([255,0,255]))
        np.testing.assert_allclose(bbox,[.2,.1,.8,.9])
        self.assertEqual(border,1)
        self.assertAlmostEqual(ratio,.48)

    def test_unrelated_background_is_not_silently_accepted(self):
        image=Image.new('RGB',(100,100),'#00ff00')
        ImageDraw.Draw(image).rectangle((20,10,79,89), fill='navy')
        _,border,ratio=geometry(image,np.array([255,0,255]))
        self.assertEqual(border,0)
        self.assertEqual(ratio,1)


    def test_gradient_has_a_subject_box_but_is_not_uniform(self):
        rgb=np.empty((100,100,3),dtype=np.uint8)
        for y in range(100):rgb[y,:,:]=np.array([155,60,110])+(np.array([225,20,180])-np.array([155,60,110]))*y/99
        image=Image.fromarray(rgb)
        ImageDraw.Draw(image).rectangle((20,10,79,89),fill='navy')
        box,_,ratio,valid,spread=subject_geometry(image,np.array([255,0,255]))
        np.testing.assert_allclose(box,[.2,.1,.8,.9])
        self.assertTrue(valid);self.assertAlmostEqual(ratio,.48);self.assertGreater(spread,40)

    def test_skin_colour_is_not_the_magenta_background(self):
        image=Image.new('RGB',(100,100),(170,70,120))
        ImageDraw.Draw(image).rectangle((20,10,79,89),fill=(210,160,135))
        box,_,ratio,valid,_=subject_geometry(image,np.array([255,0,255]))
        np.testing.assert_allclose(box,[.2,.1,.8,.9])
        self.assertTrue(valid);self.assertAlmostEqual(ratio,.48)

    def test_unrelated_hue_keeps_geometry_invalid(self):
        image=Image.new('RGB',(100,100),'green')
        ImageDraw.Draw(image).rectangle((20,10,79,89),fill='navy')
        _,_,_,valid,_=subject_geometry(image,np.array([255,0,255]))
        self.assertFalse(valid)


    def test_radial_gradient_is_detected_even_when_corners_match(self):
        yy,xx=np.mgrid[:100,:100]
        center=np.exp(-((xx-49.5)**2+(yy-49.5)**2)/900)
        rgb=np.empty((100,100,3),dtype=np.uint8)
        rgb[:,:,0]=140+100*center;rgb[:,:,1]=30+70*center;rgb[:,:,2]=100+70*center
        image=Image.fromarray(rgb)
        ImageDraw.Draw(image).rectangle((35,20,64,79),fill='navy')
        _,_,_,valid,spread=subject_geometry(image,np.array([255,0,255]))
        self.assertTrue(valid);self.assertGreater(spread,40)

    def test_single_background_grain_does_not_expand_person_box(self):
        image=Image.new('RGB',(100,100),(170,70,120))
        draw=ImageDraw.Draw(image);draw.rectangle((20,10,79,89),fill='navy');draw.point((1,50),fill='navy')
        box,_,_,valid,_=subject_geometry(image,np.array([255,0,255]))
        self.assertTrue(valid);np.testing.assert_allclose(box,[.2,.1,.8,.9])


if __name__=='__main__':
    unittest.main()
